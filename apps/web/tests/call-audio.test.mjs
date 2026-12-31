// El sonido de la pantalla tiene su propio volumen y la prueba de micrófono no llega a la sala.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const { build } = createRequire(createRequire(join(root, 'package.json')).resolve('vite'))('esbuild');
const dir = mkdtempSync(join(tmpdir(), 'ezydc-audio-'));
after(() => rmSync(dir, { recursive: true, force: true }));
await build({
  stdin: { contents: "export * from './src/features/app/call/volumes'; export { MicPipeline } from './src/lib/mic'; export { useCallStore } from './src/stores/call';", resolveDir: root, loader: 'ts' },
  bundle: true, platform: 'node', format: 'esm', outfile: join(dir, 'audio.mjs'), logLevel: 'error',
});

const gains = [];
const node = (extra = {}) => ({ connect: (next) => next, ...extra });
const track = () => ({ stop() {} });
globalThis.window = globalThis;
globalThis.document = { hidden: false };
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { mediaDevices: { getUserMedia: async () => ({ getTracks: () => [track()] }) } } });
globalThis.AudioContext = class {
  currentTime = 0;
  resume = async () => {};
  close = async () => {};
  createMediaStreamSource = () => node();
  createMediaStreamDestination = () => node({ stream: { getAudioTracks: () => [track()] } });
  createAnalyser = () => node({ fftSize: 0, getFloatTimeDomainData: (a) => a.fill(0.5) });
  createGain = () => { const g = node({ gain: { value: 1, setTargetAtTime(v) { this.value = v; } } }); gains.push(g); return g; };
};
const { applyVolume, MicPipeline, useCallStore } = await import(pathToFileURL(join(dir, 'audio.mjs')).href);

function heard(volumes, output = 100) {
  const out = {};
  applyVolume({ identity: 'ana', setVolume: (v, source) => { out[source] = v; } }, volumes, output);
  return out;
}

test('lowering the shared screen leaves the voice alone, and the other way round', () => {
  assert.deepEqual(heard({ ana: { screen: 20 } }), { microphone: 1, screen_share_audio: 0.2 });
  assert.deepEqual(heard({ ana: { voice: 0 } }), { microphone: 0, screen_share_audio: 1 });
  assert.deepEqual(heard({ leo: { voice: 0, screen: 0 } }, 50), { microphone: 0.5, screen_share_audio: 0.5 });
});

for (const mode of ['open', 'ptt']) {
  test(`a silenced microphone sends nothing in ${mode} mode and comes back afterwards`, async () => {
    const settings = { mode, sensitivity: -100, inputVolume: 100 };
    const mic = await MicPipeline.open(settings);
    const gate = gains.at(-1).gain;
    mic.setHeld(true);
    assert.equal(gate.value, 1);
    mic.setSilenced(true);
    mic.setHeld(true);
    mic.configure(settings);
    assert.equal(gate.value, 0);
    mic.setSilenced(false);
    assert.equal(gate.value, 1);
    mic.close();
  });
}

test('the call stays silenced until every microphone test has ended', () => {
  const testing = () => useCallStore.getState().micTests > 0;
  const endA = useCallStore.getState().beginMicTest();
  const endB = useCallStore.getState().beginMicTest();
  endA();
  endA();
  assert.equal(testing(), true);
  endB();
  assert.equal(testing(), false);
});
