// Una llamada directa no puede quedarse sonando, conectar dos veces ni revivir después de cancelarla.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, beforeEach, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const { build } = createRequire(createRequire(join(root, 'package.json')).resolve('vite'))('esbuild');
const dir = mkdtempSync(join(tmpdir(), 'ezydc-ring-'));
after(() => rmSync(dir, { recursive: true, force: true }));
await build({
  stdin: { contents: "export * from './src/stores/ring'; export { useCallStore } from './src/stores/call';", resolveDir: root, loader: 'ts' },
  bundle: true, platform: 'node', format: 'esm', outfile: join(dir, 'ring.mjs'), logLevel: 'error', define: { 'import.meta.env': '{}' },
});
globalThis.window = globalThis;
globalThis.document = { cookie: '' };
const ring = await import(pathToFileURL(join(dir, 'ring.mjs')).href);
const { useRing, useCallStore } = ring;

const leo = { id: 'leo', username: 'leo', displayName: null, avatarUrl: null };
let requests, replies, paths;
const go = (p) => paths.push(p);
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
globalThis.fetch = async (url, init) => {
  const path = String(url).replace(/^.*\/api/, '');
  requests.push(`${path} ${init?.body ?? ''}`.trim());
  const reply = replies[path];
  return reply ? reply() : new Response(null, { status: 204 });
};
beforeEach(() => { requests = []; replies = {}; paths = []; ring.clearRings(); useCallStore.getState().leave(); });
after(() => ring.clearRings());

test('answering connects the caller once, keeping the chosen microphone', async () => {
  replies['/calls/dm'] = () => json({ state: 'ringing', id: 'r1' });
  await ring.startCall('dm', leo, go);
  assert.equal(useRing.getState().outgoing.status, 'calling');
  ring.toggleOutgoingMic();
  ring.receiveCallEnd({ id: 'otra', channelId: 'dm', reason: 'accepted' }, go);
  assert.equal(useCallStore.getState().active, null); // aviso de una llamada anterior
  ring.receiveCallEnd({ id: 'r1', channelId: 'dm', reason: 'accepted' }, go);
  ring.receiveCallEnd({ id: 'r1', channelId: 'dm', reason: 'accepted' }, go);
  assert.deepEqual(paths, ['/channels/@me/dm']);
  const { active } = useCallStore.getState();
  assert.equal(active.peer.id, 'leo'); assert.equal(active.mic, false);
  assert.equal(useRing.getState().outgoing, null);
});
test('cancelling before the server replies hangs up the late call', async () => {
  let reply; replies['/calls/dm'] = () => new Promise((r) => { reply = () => r(json({ state: 'ringing', id: 'r2' })); });
  const started = ring.startCall('dm', leo, go);
  await new Promise((r) => setTimeout(r, 5));
  ring.closeOutgoing(); reply(); await started;
  assert.equal(useRing.getState().outgoing, null);
  assert.ok(requests.includes('/calls/dm/end {"id":"r2"}'));
});
test('busy and unanswered calls stay visible until closed', async () => {
  replies['/calls/dm'] = () => json({ state: 'busy', id: null });
  await ring.startCall('dm', leo, go);
  assert.equal(useRing.getState().outgoing.status, 'busy');
  replies['/calls/dm'] = () => json({ state: 'ringing', id: 'r3' });
  await ring.startCall('dm', leo, go);
  ring.receiveCallEnd({ id: 'r3', channelId: 'dm', reason: 'missed' }, go);
  assert.equal(useRing.getState().outgoing.status, 'missed');
  const before = requests.length;
  ring.closeOutgoing();
  assert.equal(requests.length, before); // ya terminó: nada que colgar
});
test('a call answered on another device stops ringing here', async () => {
  ring.receiveRing({ id: 'r4', channelId: 'dm', from: leo, expiresInMs: 30_000 });
  ring.receiveCallEnd({ id: 'r4', channelId: 'dm', reason: 'accepted' }, go);
  assert.equal(useRing.getState().incoming, null);
  assert.equal(useCallStore.getState().active, null);
  ring.receiveRing({ id: 'r5', channelId: 'dm', from: leo, expiresInMs: 30_000 });
  await ring.acceptCall(go);
  assert.equal(useCallStore.getState().active.channelId, 'dm');
});
