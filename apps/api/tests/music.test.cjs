const assert = require('node:assert/strict');
const { test, mock } = require('node:test');
const { MusicService } = require('../dist/channels/music.service');
function setup() {
  const map = new Map(); const events = [];
  const cache = { get: async (k) => (map.has(k) ? JSON.parse(map.get(k)) : null), set: async (k, v) => void map.set(k, JSON.stringify(v)), del: async (k) => void map.delete(k) };
  const service = new MusicService(cache, { emitToChannelViewers: async (_m, e, p) => void events.push([e, p]) });
  return { events, act: (body) => service.act({ id: 'c1' }, 'u1', body), get: () => service.get('c1') };
}
const link = (n) => ({ action: 'add', url: `https://youtu.be/aaaaaaaaaa${n}` });
test('shared music keeps the queue, the clock and skips only once', async (t) => {
  t.after(() => mock.restoreAll());
  mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify({ title: 'Canción' }), { status: 200 }));
  const m = setup();
  await Promise.all([m.act(link(1)), m.act(link(2)), m.act(link(3))]);
  let s = await m.get();
  assert.equal(s.current.title, 'Canción'); assert.equal(s.queue.length, 2); assert.equal(s.playing, true);
  const first = s.current.id;
  const lastInQueue = s.queue[1].id;
  s = await m.act({ action: 'move', itemId: lastInQueue, direction: 'up' });
  assert.equal(s.queue[0].id, lastInQueue);
  assert.deepEqual(m.events.at(-1), ['MUSIC_UPDATE', s]);
  await m.act({ action: 'seek', positionMs: 60_000 });
  s = await m.act({ action: 'pause' });
  assert.ok(s.positionMs >= 60_000 && s.positionMs < 61_000);
  assert.equal(s.playing, false);
  assert.deepEqual(m.events.at(-1), ['MUSIC_UPDATE', s]);
  s = await m.act({ action: 'play', itemId: first });
  assert.equal(s.playing, true);
  assert.deepEqual(m.events.at(-1), ['MUSIC_UPDATE', s]);
  // Dos personas avisan del final a la vez: avanza una sola canción.
  await Promise.all([m.act({ action: 'next', itemId: first }), m.act({ action: 'next', itemId: first })]);
  s = await m.get();
  assert.equal(s.current.id, lastInQueue); assert.equal(s.queue.length, 1); assert.equal(s.playing, true);
  const eventCount = m.events.length;
  assert.equal((await m.act({ action: 'pause', itemId: first })).playing, true);
  assert.equal(m.events.length, eventCount);
  await m.act({ action: 'stop' });
  assert.equal((await m.get()).current, null);
  assert.equal(m.events.at(-1)[0], 'MUSIC_UPDATE');
});
test('shared music refuses other sites and unavailable videos', async (t) => {
  t.after(() => mock.restoreAll());
  const fetched = mock.method(globalThis, 'fetch', async () => new Response('', { status: 404 }));
  const m = setup();
  await assert.rejects(m.act({ action: 'add', url: 'http://169.254.169.254/latest' }), /YouTube o de Spotify/);
  assert.equal(fetched.mock.callCount(), 0);
  await assert.rejects(m.act(link(1)), /no existe/);
});
