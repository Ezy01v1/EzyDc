require('reflect-metadata');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { Permission: P } = require('@ezydc/shared');
const { SecretBox } = require('../dist/common/secret-box');
const { hotp, base32Encode, verifyTotp } = require('../dist/auth/totp');
const { CacheService } = require('../dist/core/cache.service');
const { PresenceService } = require('../dist/core/presence.service');
const { AuthGuard } = require('../dist/auth/auth.guard');
const { RedisThrottlerStorage } = require('../dist/common/redis-throttler.storage');
const { previewText } = require('../dist/overview/overview.service');
const { MessagesService } = require('../dist/messages/messages.service');
const { CleanupService } = require('../dist/storage/cleanup.service');
const { PermissionsService } = require('../dist/core/permissions.service');
const { AuthService } = require('../dist/auth/auth.service');
const { RelationshipsService } = require('../dist/users/relationships.service');
const { ThreadsService } = require('../dist/threads/threads.service');
const { assertSafeUrl, isBlockedIp, safeFetch } = require('../dist/previews/safe-fetch');

test('TOTP matches RFC 6238 SHA1 vectors and rejects replay', () => {
  const key = Buffer.from('12345678901234567890');
  assert.equal(hotp(key, 1, 8), '94287082');
  const code = hotp(key, 2);
  assert.equal(verifyTotp(base32Encode(key), code, -1, 60_000), 2);
  assert.equal(verifyTotp(base32Encode(key), code, 2, 60_000), null);
  assert.equal(verifyTotp(base32Encode(key), 'invalid', -1, 60_000), null);
});
test('TOTP encryption rejects tampering and wrong keys', () => {
  const box = new SecretBox(Buffer.alloc(32, 1).toString('base64'), '');
  const sealed = box.seal('secret');
  assert.equal(box.open(sealed), 'secret');
  const [iv, tag, cipher] = sealed.split('.');
  assert.throws(() => box.open([iv, tag, Buffer.from('changed').toString('base64url')].join('.')));
  assert.throws(() => new SecretBox(Buffer.alloc(32, 2).toString('base64'), '').open(sealed));
});
test('presence handles multiple tabs, renewed leases and crashed instances', async (t) => {
  const original = Date.now; let now = 1000; Date.now = () => now; t.after(() => Date.now = original);
  const cache = new CacheService({});
  const presence = new PresenceService(cache, {}, {});
  assert.equal(await presence.update('u', 'tab1'), 1);
  assert.equal(await presence.update('u', 'tab2'), 2);
  assert.equal(await presence.update('u', 'tab1', true), 1);
  now += 60_000;
  assert.equal(await presence.update('u', 'tab2'), 1);
  now += 60_000;
  assert.equal(await presence.update('u'), 1);
  now += 31_000;
  assert.equal(await presence.update('u'), 0);
});
test('revoked, expired, or other-user sessions cannot authenticate with an otherwise valid JWT', async () => {
  const request = { cookies: { access_token: 'signed' }, headers: {} };
  const ctx = { getType: () => 'http', getHandler: () => ({}), getClass: () => ({}), switchToHttp: () => ({ getRequest: () => request }) };
  for (const session of [null, { userId: 'u', revokedAt: new Date(), expiresAt: new Date(Date.now() + 10000) }, { userId: 'u', expiresAt: new Date(0) }, { userId: 'other', expiresAt: new Date(Date.now() + 10000) }]) {
    const guard = new AuthGuard({ getAllAndOverride: () => false }, { verify: () => ({ sub: 'u', sid: 's' }) }, { session: { findUnique: async () => session } });
    await assert.rejects(() => guard.canActivate(ctx), { status: 401 });
  }
  const guard = new AuthGuard({ getAllAndOverride: () => false }, { verify: () => ({ sub: 'u', sid: 's' }) }, { session: { findUnique: async () => ({ userId: 'u', expiresAt: new Date(Date.now() + 10000) }) } });
  assert.equal(await guard.canActivate(ctx), true);
  assert.deepEqual(request.user, { id: 'u', sessionId: 's' });
});
test('local rate limit blocks requests above limit', async (t) => {
  const store = new RedisThrottlerStorage(new CacheService({})); t.after(() => store.onApplicationShutdown());
  assert.equal((await store.increment('x', 10000, 1, 10000, 'default')).isBlocked, false);
  assert.equal((await store.increment('x', 10000, 1, 10000, 'default')).isBlocked, true);
});
test('message text checks external emoji permission, membership and unknown ids', async () => {
  const content = '<:sample:01234567-0123-4123-8123-012345678901>';
  const prisma = { emoji: { findMany: async () => [{ serverId: 'other' }] } };
  const perms = { getBase: async () => ({}) };
  const service = new MessagesService(prisma, perms);
  await assert.rejects(() => service.validateEmojis(content, 'server', 'u', 0n), { status: 403 });
  await service.validateEmojis(content, 'server', 'u', P.USE_EXTERNAL_EMOJIS);
  perms.getBase = async () => null;
  await assert.rejects(() => service.validateEmojis(content, null, 'u', 0n), { status: 403 });
  prisma.emoji.findMany = async () => [];
  await assert.rejects(() => service.validateEmojis(content, 'server', 'u', P.USE_EXTERNAL_EMOJIS), { status: 400 });
});
test('cleanup keeps referenced and recent objects, removing only old orphans', async () => {
  const deleted = [];
  const storage = { publicUrl: (k) => `https://cdn/${k}`, list: async (prefix) => ({ objects: prefix === 'att/' ? [
    { key: 'att/used', modified: new Date(0) }, { key: 'att/orphan', modified: new Date(0) }, { key: 'att/recent', modified: new Date() },
  ] : [] }), deleteAndWait: async (keys) => deleted.push(...keys) };
  const prisma = { attachment: { findMany: async () => [{ url: 'https://cdn/att/used' }] }, emoji: { findMany: async () => [] } };
  const service = new CleanupService(storage, prisma, {}, {});
  assert.equal(await service.run(true), 1); assert.deepEqual(deleted, []);
  assert.equal(await service.run(), 1); assert.deepEqual(deleted, ['att/orphan']);
});
test('SSRF rejects private networks, metadata, credentials and nonstandard ports', () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '169.254.169.254', '::1', '::ffff:127.0.0.1', 'fc00::1']) assert.equal(isBlockedIp(ip), true);
  for (const url of ['http://127.0.0.1', 'http://localhost', 'https://example.com:444', 'https://user:pass@example.com', 'file:///etc/passwd']) assert.throws(() => assertSafeUrl(url));
  assert.equal(isBlockedIp('8.8.8.8'), false);
});
test('SSRF validates an internal redirect before making the second request', async (t) => {
  const https = require('node:https'); const original = https.request; let calls = 0;
  t.after(() => https.request = original);
  https.request = (url, options, callback) => {
    calls++;
    const req = new EventEmitter();
    req.destroy = (e) => { if (e) req.emit('error', e); req.emit('close'); };
    req.end = () => queueMicrotask(() => { const res = new EventEmitter(); res.statusCode = 302; res.headers = { location: 'http://169.254.169.254/latest/meta-data' }; res.resume = () => req.emit('close'); callback(res); });
    return req;
  };
  await assert.rejects(() => safeFetch('https://example.com'), /Dirección no permitida/);
  assert.equal(calls, 1);
});

test('thread permissions always use current parent overwrites', async () => {
  const service = new PermissionsService({}, new CacheService({}), {});
  const parent = { id: 'parent', serverId: 'server', type: 'TEXT', overwrites: [] };
  const thread = { id: 'thread', parentId: 'parent', serverId: 'server', type: 'THREAD', overwrites: [] };
  service.getChannelMeta = async (id) => id === 'thread' ? thread : parent;
  service.getBase = async () => ({ perms: P.VIEW_CHANNEL, roleIds: [] });
  assert.equal((await service.channelPermissions('thread', 'user')).perms, P.VIEW_CHANNEL);
  parent.overwrites = [{ targetId: 'server', type: 'ROLE', allow: '0', deny: P.VIEW_CHANNEL.toString() }];
  await assert.rejects(() => service.assertChannel('thread', 'user'), { status: 404 });
});
test('automatic archive compares activity version to avoid archiving a concurrently active thread', async () => {
  const updated = []; const events = [];
  const channel = { id: 'thread', serverId: 's', parentId: 'p', type: 'THREAD', archived: false, threadLastActiveAt: new Date(0), name: 'thread' };
  const prisma = { channel: { findMany: async () => [channel], updateMany: async (q) => { updated.push(q); return { count: 1 }; } } };
  const perms = { invalidateChannel: async () => {}, getChannelMeta: async () => channel, emitToChannelViewers: async (...args) => events.push(args) };
  await new ThreadsService(prisma, perms, {}).archiveInactive();
  assert.equal(updated[0].where.threadLastActiveAt, channel.threadLastActiveAt);
  assert.equal(updated[0].data.archived, true);
  assert.equal(events[0][1], 'CHANNEL_UPDATE');
});
test('reopening a thread starts a fresh inactivity period', async () => {
  let data;
  const channel = { id:'t', ownerId:'u', type:'THREAD', archived:true };
  const service = new ThreadsService({channel:{update:async(q)=>{data=q.data;return {...channel,...q.data};}}}, {invalidateChannel:async()=>{},getChannelMeta:async()=>null}, {});
  service.get = async () => ({ ...channel, permissions: '0' });
  await service.archive('t','u',false);
  assert.equal(data.archived,false); assert.ok(data.threadLastActiveAt instanceof Date);
});

test('message previews hide internal markup and stay on one short line', () => {
  const id = '01a2a434-e2f5-7dd2-b19a-f8a220c03543';
  assert.equal(previewText(`Hola <@${id}>\n\nmira  <:risa:${id}>`, new Map([[id, 'Lucía']])), 'Hola @Lucía mira :risa:');
  assert.equal(previewText(`<@${id}> <@&${id}>`, new Map()), '@usuario @rol');
  const long = previewText('😀'.repeat(400), new Map());
  assert.ok(long.endsWith('…') && !long.includes('\uFFFD') && [...long].length < 400);
});
test('registration code is checked before anything else', async () => {
  let created = 0;
  const prisma = { user: { create: async () => { created++; throw new Error('stop'); } } };
  const service = (REGISTRATION_CODE) => new AuthService(prisma, {}, {}, { REGISTRATION_CODE });
  const input = { email: 'a@example.test', username: 'ana', password: 'una-clave-larga' };
  for (const code of [undefined, '', 'malo', 'amigos-2027 ']) await assert.rejects(service('amigos-2027').register({ ...input, code }, {}), { status: 403 });
  assert.equal(created, 0);
  await assert.rejects(service('amigos-2027').register({ ...input, code: 'amigos-2027' }, {}), /stop/);
  await assert.rejects(service(undefined).register(input, {}), /stop/);
  assert.equal(created, 2);
});
test('friend events tell the other person what changed, but never reveal a block', async () => {
  const run = async (action, own, other) => {
    const sent = [];
    const row = (type) => (type ? { type } : null);
    const tx = { $queryRaw: async () => [{ id: 'a' }, { id: 'b' }], relationship: { findUnique: async ({ where }) => row(where.userId_targetId.userId === 'a' ? own : other), upsert: async () => {}, deleteMany: async () => {}, create: async () => {} } };
    const prisma = { $transaction: (fn) => fn(tx), user: { findUniqueOrThrow: async () => ({ id: 'a' }) } };
    await new RelationshipsService(prisma, {}, { emit: (room, event, p) => sent.push([room, event, p.type]) }).change('a', 'b', action);
    return sent;
  };
  assert.deepEqual(await run('request', null, null), [['user:b', 'RELATIONSHIP_UPDATE', 'PENDING_INCOMING']]);
  assert.deepEqual(await run('request', 'PENDING_OUTGOING', 'PENDING_INCOMING'), []);
  assert.deepEqual(await run('accept', 'PENDING_INCOMING', 'PENDING_OUTGOING'), [['user:b', 'RELATIONSHIP_UPDATE', 'FRIEND']]);
  assert.deepEqual(await run('remove', 'FRIEND', 'FRIEND'), [['user:b', 'RELATIONSHIP_UPDATE', null]]);
  assert.deepEqual(await run('block', 'FRIEND', 'FRIEND'), await run('remove', 'FRIEND', 'FRIEND'));
  assert.deepEqual(await run('block', null, null), []);
  assert.deepEqual(await run('block', null, 'BLOCKED'), []);
});
