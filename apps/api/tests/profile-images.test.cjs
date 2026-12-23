const test = require('node:test');
const assert = require('node:assert/strict');
const { ProfileImageUploadInput } = require('@ezydc/shared');
const { CacheService } = require('../dist/core/cache.service');
const { UploadsService } = require('../dist/storage/uploads.service');
const { UsersService } = require('../dist/users/users.service');
const { CleanupService } = require('../dist/storage/cleanup.service');

test('profile image schema rejects active formats, oversized and empty uploads', () => {
  for (const contentType of ['image/svg+xml', 'text/html', 'image/gif']) assert.equal(ProfileImageUploadInput.safeParse({ contentType, size: 100 }).success, false);
  for (const size of [0, -1, 2 * 1024 * 1024 + 1]) assert.equal(ProfileImageUploadInput.safeParse({ contentType: 'image/webp', size }).success, false);
  assert.equal(ProfileImageUploadInput.safeParse({ contentType: 'image/webp', size: 100 }).success, true);
});

test('profile image ticket is bound to owner and image kind and can only be committed once', async () => {
  const writes = [];
  const user = { id: 'alice', username: 'alice', avatarUrl: null, bannerUrl: null };
  const storage = { presignPut: async () => ({ url: 'https://cdn/upload', headers: {} }), size: async () => 100, publicUrl: (key) => `https://cdn/${key}` };
  const uploads = new UploadsService(new CacheService({}), storage);
  const service = new UsersService({ user: { update: async ({ data }) => { writes.push(data); Object.assign(user, data); return user; } } }, {}, {}, storage, uploads);
  const ticket = await service.requestImageUpload('alice', 'avatar', { contentType: 'image/webp', size: 100 });
  await assert.rejects(() => service.setImage('bob', 'avatar', ticket.uploadId), { status: 400 });
  await assert.rejects(() => service.setImage('alice', 'banner', ticket.uploadId), { status: 400 });
  assert.equal(writes.length, 0);
  const result = await service.setImage('alice', 'avatar', ticket.uploadId);
  assert.match(result.avatarUrl, /^https:\/\/cdn\/profiles\/alice\/avatar\//);
  await assert.rejects(() => service.setImage('alice', 'avatar', ticket.uploadId), { status: 400 });
  assert.equal(writes.length, 1);
  assert.equal((await service.removeImage('alice', 'avatar')).avatarUrl, null);
});

test('cleanup preserves profile avatars and banners and removes old unused profile images', async () => {
  const deleted = [];
  const storage = { publicUrl: (key) => `https://cdn/${key}`, list: async (prefix) => ({ objects: prefix !== 'profiles/' ? [] : ['avatar', 'banner', 'orphan'].map((name) => ({ key: `profiles/${name}`, modified: new Date(0) })) }), deleteAndWait: async (keys) => deleted.push(...keys) };
  const prisma = { attachment: { findMany: async () => [] }, emoji: { findMany: async () => [] }, user: { findMany: async () => [{ avatarUrl: 'https://cdn/profiles/avatar', bannerUrl: 'https://cdn/profiles/banner' }] } };
  assert.equal(await new CleanupService(storage, prisma, {}, {}).run(), 1);
  assert.deepEqual(deleted, ['profiles/orphan']);
});
