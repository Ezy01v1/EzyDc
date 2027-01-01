// Los enlaces de la app se abren dentro; los borradores y volúmenes sobreviven a cambiar de pantalla.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const { build } = createRequire(createRequire(join(root, 'package.json')).resolve('vite'))('esbuild');
const dir = mkdtempSync(join(tmpdir(), 'ezydc-links-'));
after(() => rmSync(dir, { recursive: true, force: true }));
await build({
  stdin: { contents: "export * from './src/lib/appLink'; export * from './src/lib/personal';", resolveDir: root, loader: 'ts' },
  bundle: true, platform: 'node', format: 'esm', outfile: join(dir, 'links.mjs'), logLevel: 'error',
});
const store = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) } });
const { parseAppLink, findAppLinks, loadDraft, saveDraft, clearDrafts, loadVolumes, saveVolume } = await import(pathToFileURL(join(dir, 'links.mjs')).href);

const O = 'https://ezydc.test';
const A = '01a2a92c-4f21-72e2-859d-caf3ce3becea';
const B = '01a2a92c-4f30-7623-ab3a-309fd40c7f27';

test('only links to this app are opened inside it', () => {
  assert.deepEqual(parseAppLink(`${O}/invite/fNkj5z2A`, O), { kind: 'invite', path: '/invite/fNkj5z2A', code: 'fNkj5z2A' });
  assert.equal(parseAppLink(`${O}/channels/${A}/${B}?at=x`, O).path, `/channels/${A}/${B}?at=x`);
  for (const url of [`https://otra.test/invite/abc`, `${O}.otra.test/invite/abc`, `https://ezydc.test@otra.test/invite/abc`, `http://ezydc.test/invite/abc`, `${O}/api/auth/logout`, `${O}/channels/algo`, 'nada'])
    assert.equal(parseAppLink(url, O), null, url);
});

test('links in a message are found once each', () => {
  assert.equal(findAppLinks(`Entra: ${O}/channels/${A}/${B}. O (${O}/invite/abc) y ${O}/invite/abc, https://otra.test/x`, O).length, 2);
});

test('each chat and account keeps its own draft until it is sent', () => {
  saveDraft('ana', 'c1', 'hola a med');
  saveDraft('ana', 'c2', 'otro');
  assert.equal(loadDraft('ana', 'c1'), 'hola a med');
  assert.equal(loadDraft('leo', 'c1'), '');
  saveDraft('ana', 'c1', '');
  assert.equal(loadDraft('ana', 'c1'), '');
  assert.equal(loadDraft('ana', 'c2'), 'otro');
  clearDrafts('ana');
  assert.equal(loadDraft('ana', 'c2'), '');
});

test('volumes are remembered and damaged storage is ignored', () => {
  saveVolume('leo', { voice: 40 });
  assert.equal(loadVolumes().leo.voice, 40);
  saveVolume('leo', { voice: 100, screen: 100 });
  assert.equal(loadVolumes().leo, undefined);
  store.set('ezydc:person-volumes', '{"x":{"voice":"fuerte"},"y":null}');
  assert.equal(loadVolumes().x.voice, undefined);
  store.set('ezydc:person-volumes', 'roto');
  assert.deepEqual(loadVolumes(), {});
});
