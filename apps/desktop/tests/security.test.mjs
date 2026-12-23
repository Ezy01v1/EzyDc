import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isAllowedPermission, isAppUrl, isExternalUrl } from '../src/security.ts';

const APP = 'https://ezydc.example';
test('only the app origin stays inside the window', () => {
  assert.equal(isAppUrl('https://ezydc.example/channels', APP), true);
  for (const url of ['https://ezydc.example.evil.com/', 'http://ezydc.example/', 'https://evil.com/?https://ezydc.example', 'file:///C:/x', 'no es una url']) assert.equal(isAppUrl(url, APP), false, url);
});
test('system protocols never leave the app', () => {
  assert.equal(isExternalUrl('https://example.com'), true);
  for (const url of ['file:///C:/Windows/System32/calc.exe', 'ms-settings:', 'javascript:alert(1)', 'smb://x', '']) assert.equal(isExternalUrl(url), false, url);
});
test('microphone and screen are only for the app', () => {
  assert.equal(isAllowedPermission('media', `${APP}/`, APP), true);
  assert.equal(isAllowedPermission('media', 'https://evil.com/', APP), false);
  assert.equal(isAllowedPermission('openExternal', `${APP}/`, APP), false);
});
