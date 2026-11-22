import assert from 'node:assert/strict';
import test from 'node:test';
import { parseStoredTheme } from '../src/lib/client/theme';

test('site theme accepts existing plain and legacy JSON preferences', () => {
  for (const theme of ['light', 'dark'] as const) {
    assert.equal(parseStoredTheme(theme), theme);
    assert.equal(parseStoredTheme(JSON.stringify(theme)), theme);
  }
});

test('invalid or missing theme preferences use dark mode', () => {
  for (const value of [null, '', '{broken', 'null', 'true', '"other"', '{}'])
    assert.equal(parseStoredTheme(value), 'dark');
});
