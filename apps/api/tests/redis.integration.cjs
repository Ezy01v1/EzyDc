require('reflect-metadata');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { CacheService } = require('../dist/core/cache.service');
const { PresenceService } = require('../dist/core/presence.service');
const { RedisThrottlerStorage } = require('../dist/common/redis-throttler.storage');
const url = process.env.REDIS_TEST_URL;
if (!url) throw new Error('Define REDIS_TEST_URL con una instancia de pruebas');

test('Redis comparte límites atómicos entre dos instancias y libera el bloqueo al caducar', async () => {
  const key = `ezydc-test-${randomUUID()}`;
  const caches = [new CacheService({ REDIS_URL: url }), new CacheService({ REDIS_URL: url })];
  const stores = caches.map((c) => new RedisThrottlerStorage(c));
  try {
    const results = await Promise.all(Array.from({ length: 10 }, (_, i) => stores[i % 2].increment(key, 10_000, 5, 300, 'default')));
    assert.equal(results.filter((r) => !r.isBlocked).length, 5);
    assert.equal((await stores[1].increment(key, 10_000, 5, 300, 'default')).isBlocked, true);
    await new Promise((r) => setTimeout(r, 350));
    assert.equal((await stores[0].increment(key, 10_000, 5, 300, 'default')).isBlocked, false);
  } finally {
    await caches[0].redis.del(`rate:{${key}}:default:hits`, `rate:{${key}}:default:block`);
    await Promise.all(caches.map((c) => c.onModuleDestroy()));
    stores.forEach((s) => s.onApplicationShutdown());
  }
});

test('Redis consume un vale una vez incluso con dos consumidores simultáneos', async () => {
  const caches = [new CacheService({ REDIS_URL: url }), new CacheService({ REDIS_URL: url })];
  const key = `ezydc-test:${randomUUID()}:ticket`;
  try {
    await caches[0].set(key, { allowed: true }, 30);
    const results = await Promise.all(caches.map((c) => c.take(key)));
    assert.equal(results.filter((r) => r?.allowed).length, 1);
    assert.equal(results.filter((r) => r === null).length, 1);
  } finally { await caches[0].del(key); await Promise.all(caches.map((c) => c.onModuleDestroy())); }
});

test('Redis combina concesiones de sockets de réplicas distintas y descarta solo las vencidas', async () => {
  const user = randomUUID();
  const caches = [new CacheService({ REDIS_URL: url }), new CacheService({ REDIS_URL: url })];
  const presence = caches.map((c) => new PresenceService(c, {}, {}));
  try {
    assert.equal(await presence[0].update(user, 'replica-a'), 1);
    assert.equal(await presence[1].update(user, 'replica-b'), 2);
    await caches[0].redis.zadd(`presence:leases:${user}`, Date.now() - 1, 'replica-a');
    assert.equal(await presence[1].update(user), 1);
    assert.equal(await presence[1].update(user, 'replica-b', true), 0);
  } finally {
    await caches[0].redis.del(`presence:leases:${user}`);
    await caches[0].redis.zrem('presence:leases:users', user);
    await Promise.all(caches.map((c) => c.onModuleDestroy()));
  }
});
