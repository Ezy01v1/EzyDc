import assert from 'node:assert/strict';
import test from 'node:test';
import { virtualKey } from '../src/ptt.ts';

test('push to talk maps only a single supported Windows key', () => {
  assert.equal(virtualKey('KeyV'), 0x56);
  assert.equal(virtualKey('Space'), 0x20);
  assert.equal(virtualKey('ControlRight'), 0xa3);
  assert.equal(virtualKey('F24'), 0x87);
  assert.equal(virtualKey('Numpad4'), 0x64);
  assert.equal(virtualKey('Control+KeyV'), undefined);
  assert.equal(virtualKey('constructor'), undefined);
  assert.equal(virtualKey({ key: 'Space' }), undefined);
});
