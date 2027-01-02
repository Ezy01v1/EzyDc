const assert = require('node:assert/strict');
const { test } = require('node:test');
const { CallsService } = require('../dist/calls/calls.service');
const person = (id) => ({ id, username: id, displayName: null, avatarUrl: null });
function setup({ rooms = {}, others = { dm: ['ana', 'leo'], dm2: ['eva', 'leo'], dm3: ['ana', 'eva'] } } = {}) {
  const map = new Map(); const events = []; const records = []; const pushes = [];
  const cache = {
    get: async (k) => (map.has(k) ? JSON.parse(map.get(k)) : null),
    set: async (k, v) => void map.set(k, JSON.stringify(v)),
    del: async (...ks) => ks.forEach((k) => map.delete(k)),
    take: async (k) => { const v = map.get(k); map.delete(k); return v === undefined ? null : JSON.parse(v); },
  };
  const voice = {
    configured: true,
    directPeer: async (ch, me) => ({ self: person(me), peer: person(others[ch].find((u) => u !== me)) }),
    roomsOf: async (u) => rooms[u] ?? [],
  };
  const calls = new CallsService(cache, voice, { emit: (to, event, p) => void events.push({ to: [to].flat(), event, p }) },
    { recordCall: async (...a) => void records.push(a) }, { notify: (...a) => void pushes.push(a) });
  return { calls, events, records, pushes, ends: () => events.filter((e) => e.event === 'CALL_END') };
}
test('a direct call rings once and can be answered only once', async () => {
  const { calls, events, records, pushes, ends } = setup();
  const { state, id } = await calls.start('dm', 'ana');
  assert.equal(state, 'ringing');
  assert.deepEqual(events[0].to, ['user:leo']); assert.equal(events[0].event, 'CALL_RING'); assert.equal(events[0].p.from.id, 'ana');
  assert.deepEqual(pushes[0][0], ['leo']);
  assert.equal((await calls.current('leo')).id, id); assert.equal(await calls.current('ana'), null);
  assert.deepEqual(await calls.start('dm', 'ana'), { state: 'ringing', id }); // doble clic
  await assert.rejects(calls.accept('dm', 'ana', id)); // quien llama no puede contestarse
  const both = await Promise.allSettled([calls.accept('dm', 'leo', id), calls.accept('dm', 'leo', id)]);
  assert.equal(both.filter((r) => r.status === 'fulfilled').length, 1);
  assert.deepEqual(ends().map((e) => [e.to, e.p.reason]), [[['user:ana', 'user:leo'], 'accepted']]);
  await calls.end('dm', 'ana', id); // tarde: no cambia nada
  assert.equal(records.length, 0); assert.equal(await calls.current('leo'), null);
});
test('cancel, decline and timeout leave one missed call', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const s = setup();
  let { id } = await s.calls.start('dm', 'ana');
  await s.calls.end('dm', 'eva', id); assert.equal(s.records.length, 0); // ajena a la llamada
  await s.calls.end('dm', 'ana', id); await s.calls.end('dm', 'leo', id);
  assert.deepEqual(s.records, [['dm', 'ana', 'leo', 'missed', true]]);
  assert.deepEqual(s.ends()[0].to, ['user:leo']); // quien cancela no recibe el aviso
  ({ id } = await s.calls.start('dm', 'ana'));
  await s.calls.end('dm', 'leo', id);
  assert.deepEqual(s.records[1], ['dm', 'ana', 'leo', 'missed', false]);
  await s.calls.start('dm', 'ana');
  t.mock.timers.tick(30_000);
  for (let i = 0; i < 20; i++) await Promise.resolve();
  assert.equal(s.records.length, 3); assert.deepEqual(s.ends().at(-1).to, ['user:ana', 'user:leo']);
  assert.equal(await s.calls.current('leo'), null);
});
test('busy people do not ring, and crossed calls connect', async () => {
  const s = setup();
  const both = await Promise.all([s.calls.start('dm', 'ana'), s.calls.start('dm2', 'eva')]);
  assert.deepEqual(both.map((r) => r.state), ['ringing', 'busy']);
  assert.deepEqual(s.records, [['dm2', 'eva', 'leo', 'busy', true]]);
  await assert.rejects(s.calls.start('dm3', 'ana'), /otra llamada/);
  assert.equal((await s.calls.start('dm', 'leo')).state, 'accepted'); // se llamaban a la vez
  assert.equal((await s.calls.start('dm2', 'eva')).state, 'busy'); // entrando todavía en la sala
  assert.equal((await setup({ rooms: { leo: ['sala'] } }).calls.start('dm', 'ana')).state, 'busy');
  assert.equal((await setup({ rooms: { leo: ['dm'] } }).calls.start('dm', 'ana')).state, 'accepted'); // sigue dentro: se vuelve a entrar
});
