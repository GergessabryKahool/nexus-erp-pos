import assert from 'node:assert/strict';
import test from 'node:test';
import { parsePreferences } from '../src/lib/domain/preferences';
import { defaultSettings } from '../src/features/retail/utilities';

test('default glass appearance persists without rejecting its alpha-channel colors', () => {
  const parsed = parsePreferences({ appearance: defaultSettings, language: 'ar', theme: 'light' });
  assert.equal(parsed.appearance?.sidebarColor, defaultSettings.sidebarColor);
  assert.equal(parsed.appearance?.cardColor, defaultSettings.cardColor);
  assert.equal(parsed.appearance?.respectReducedMotion, true);
  assert.equal(parsed.appearance?.company, undefined);
  assert.equal(parsed.appearance?.allowNegativeStock, undefined);
  for (const color of ['#AAbbCC', 'rgb(0, 100, 255)', 'rgba(13, 20, 36, 0.92)', 'rgba(0,0,0,0)', 'rgba(255,255,255,1)']) {
    assert.equal(parsePreferences({ appearance: { cardColor: color } }).appearance?.cardColor, color);
  }
});

test('motion preference saves an explicit override and rejects non-boolean values', () => {
  for (const value of [true, false]) {
    assert.equal(parsePreferences({ appearance: { respectReducedMotion: value } }).appearance?.respectReducedMotion, value);
  }
  assert.equal(parsePreferences({ appearance: { showAnimations: true } }).appearance?.respectReducedMotion, undefined);
  for (const value of ['false', 0, null]) {
    assert.throws(() => parsePreferences({ appearance: { respectReducedMotion: value } }), /Invalid appearance toggle/);
  }
});

test('appearance rejects out-of-range channels and CSS expressions or injected declarations', () => {
  for (const color of ['rgba(256,0,0,1)', 'rgba(-1,0,0,1)', 'rgba(0,0,0,1.1)', 'rgba(0,0,0,-1)',
    'rgb(0,0,0,0.5)', 'rgba(0,0,0)', 'rgb(0,0,0);background:url(https://example.test)',
    'var(--secret)', 'url(https://example.test)', '#abc', true, null]) {
    assert.throws(() => parsePreferences({ appearance: { cardColor: color } }), /Invalid appearance color/);
  }
});
