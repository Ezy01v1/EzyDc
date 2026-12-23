const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Permission: P, ALL_PERMISSIONS, computeBasePermissions, computeChannelPermissions, hasPermission } = require('../dist/permissions');

test('owner and administrator retain all permissions', () => {
  assert.equal(computeBasePermissions({ isOwner: true, everyone: 0n, rolePerms: [] }), ALL_PERMISSIONS);
  assert.equal(computeBasePermissions({ isOwner: false, everyone: 0n, rolePerms: [P.ADMINISTRATOR] }), ALL_PERMISSIONS);
});
test('role allows are combined after everyone and member deny takes precedence', () => {
  const input = { base: P.VIEW_CHANNEL | P.SEND_MESSAGES, serverId: 'server', userId: 'user', roleIds: ['a', 'b'], overwrites: [
    { targetId: 'server', type: 'ROLE', allow: 0n, deny: P.VIEW_CHANNEL },
    { targetId: 'a', type: 'ROLE', allow: P.VIEW_CHANNEL, deny: P.SEND_MESSAGES },
    { targetId: 'b', type: 'ROLE', allow: P.SEND_MESSAGES, deny: P.VIEW_CHANNEL },
  ] };
  assert.equal(computeChannelPermissions(input), P.VIEW_CHANNEL | P.SEND_MESSAGES);
  input.overwrites.push({ targetId: 'user', type: 'MEMBER', allow: 0n, deny: P.SEND_MESSAGES });
  assert.equal(computeChannelPermissions(input), P.VIEW_CHANNEL);
});
test('unassigned roles never grant permissions and all requested flags are required', () => {
  assert.equal(computeChannelPermissions({ base: 0n, serverId: 's', userId: 'u', roleIds: [], overwrites: [{ targetId: 'other', type: 'ROLE', allow: P.VIEW_CHANNEL, deny: 0n }] }), 0n);
  assert.equal(hasPermission(P.VIEW_CHANNEL, P.VIEW_CHANNEL, P.SEND_MESSAGES), false);
});
