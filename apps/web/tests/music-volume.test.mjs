// El reproductor de YouTube devuelve un objeto en cada orden; un efecto que lo devuelva tumba la app.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '../src');

test('no effect returns the result of an external player', () => {
  const files = readdirSync(root, { recursive: true }).filter((f) => /\.tsx?$/.test(f));
  const bad = files.filter((f) => /useEffect\(\(\) => \w+\.current\?*\.?set(Volume|PlaybackRate)\(/.test(readFileSync(join(root, f), 'utf8')));
  assert.deepEqual(bad, []);
});
test('a nearly silent volume is not carried over to the next session', async () => {
  globalThis.localStorage = { getItem: () => null, setItem() {} };
  const { rememberedVolume } = await import('../src/features/app/call/musicVolume.ts');
  assert.deepEqual([null, '0', '3', 'x', '101', '5', '80'].map(rememberedVolume), [40, 40, 40, 40, 40, 5, 80]);
});
