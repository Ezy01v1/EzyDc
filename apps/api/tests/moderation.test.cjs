const assert = require('node:assert/strict');
const { test } = require('node:test');
const { JwtService } = require('@nestjs/jwt');
const { findBlockedWord } = require('../dist/moderation/word-filter');
const { toSearchQuery } = require('../dist/messages/search.service');
const { AuthService } = require('../dist/auth/auth.service');
test('word filter matches whole words, ignoring case and accents', () => {
  assert.equal(findBlockedWord('¡Qué ÁRBOL!', ['arbol']), 'arbol');
  assert.equal(findBlockedWord('verano', ['ano']), null);
  assert.equal(findBlockedWord('a.b', ['a+b']), null);
});
test('search text can never inject query operators', () => {
  assert.equal(toSearchQuery("¡Reunión mañana! | & ' :*"), 'reunion:* & manana:*');
  assert.equal(toSearchQuery('!!! & |'), '');
});
test('a password reset link works once and only with the current password', async () => {
  const user = { id: 'u1', passwordHash: 'viejo' };
  const mails = [];
  const prisma = {
    user: { findUnique: async () => ({ ...user }), updateMany: async ({ where, data }) => { if (where.passwordHash !== user.passwordHash) return { count: 0 }; user.passwordHash = data.passwordHash; return { count: 1 }; } },
    session: { findMany: async () => [], updateMany: async () => ({ count: 0 }) },
  };
  const jwt = new JwtService({ secret: 'x'.repeat(32) });
  const auth = new AuthService(prisma, jwt, {}, { CORS_ORIGINS: ['https://app.example'] }, { send: async (...a) => void mails.push(a) });
  auth.requestReset('a@example.test');
  await new Promise((r) => setTimeout(r, 20));
  const token = mails[0][2].match(/recuperar#(\S+)/)[1];
  await assert.rejects(auth.resetPassword(jwt.sign({ sub: 'u1', sid: 's' }, { audience: 'api' }), 'otraclave123'), /caducado/);
  await auth.resetPassword(token, 'otraclave123');
  assert.notEqual(user.passwordHash, 'viejo');
  await assert.rejects(auth.resetPassword(token, 'terceraclave1'), /caducado/);
});
