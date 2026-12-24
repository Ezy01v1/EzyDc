// Un chat en caché que no está en pantalla no debe quedarse sin los mensajes que llegan mientras tanto.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const { build } = createRequire(createRequire(join(root, 'package.json')).resolve('vite'))('esbuild');
const dir = mkdtempSync(join(tmpdir(), 'ezydc-web-'));
after(() => rmSync(dir, { recursive: true, force: true }));
await build({
  stdin: { contents: "export * from './src/features/app/messageSync'; export { QueryClient } from '@tanstack/react-query';", resolveDir: root, loader: 'ts' },
  bundle: true, platform: 'node', format: 'esm', outfile: join(dir, 'sync.mjs'), logLevel: 'error',
});
const { QueryClient, syncActivity } = await import(pathToFileURL(join(dir, 'sync.mjs')).href);

const key = ['messages', 'c1'];
const msg = (id) => ({ id, channelId: 'c1' });
function client(...ids) {
  const qc = new QueryClient();
  if (ids.length) qc.setQueryData(key, { pages: [ids.map(msg)], pageParams: [undefined] });
  return qc;
}
const ids = (qc) => qc.getQueryData(key)?.pages[0].map((m) => m.id);
const never = () => assert.fail('no debía pedir mensajes');

test('a cached chat that is not on screen is dropped, so opening it loads the new message', async () => {
  const qc = client('1');
  await syncActivity(qc, 'c1', '2', false, never);
  assert.equal(qc.getQueryData(key), undefined);
});
test('a chat that already has the message is left alone', async () => {
  const qc = client('1', '2');
  await syncActivity(qc, 'c1', '2', false, never);
  await syncActivity(qc, 'c1', '2', true, never);
  assert.deepEqual(ids(qc), ['1', '2']);
});
test('a visible chat that missed the message asks only for what is missing', async () => {
  const qc = client('1');
  await syncActivity(qc, 'c1', '3', true, async (after) => { assert.equal(after, '1'); return [msg('2'), msg('3')]; });
  assert.deepEqual(ids(qc), ['1', '2', '3']);
});
test('a chat that was never opened is ignored', async () => {
  const qc = client();
  await syncActivity(qc, 'c1', '2', true, never);
  assert.equal(qc.getQueryData(key), undefined);
});
