import assert from 'node:assert/strict';
import test from 'node:test';
import { appearanceColorVariables, findAppearancePreset, legacyColorDefaults } from '../src/features/retail/appearance-colors';
import { appearancePresets, defaultAppearanceColors } from '../src/features/retail/appearance-presets';
import { defaultSettings } from '../src/features/retail/utilities';

test('untouched and reset appearance retains the light and dark theme palettes', () => {
  for (const settings of [{}, defaultSettings]) {
    const light = appearanceColorVariables('light', settings);
    assert.equal(light['--nav'], 'rgba(255, 255, 255, 0.96)');
    assert.equal(light['--bg'], '#faf9f7');
    assert.equal(light['--card'], 'rgba(255, 255, 255, 0.94)');
    assert.equal(light['--text'], '#1c1917');
    assert.equal(light['--primary'], '#4266d5');
    assert.equal(light['--primary-foreground'], '#ffffff');
    assert.equal(light['--accent'], '#287c80');
    const dark = appearanceColorVariables('dark', settings);
    assert.equal(dark['--nav'], 'rgba(30, 46, 78, 0.82)');
    assert.equal(dark['--bg'], '#0c1428');
    assert.equal(dark['--card'], 'rgba(39, 51, 77, 0.56)');
    assert.equal(dark['--text'], '#f5f5fa');
    assert.equal(dark['--primary'], '#9bbcff');
    assert.equal(dark['--primary-foreground'], '#000000');
    assert.equal(dark['--accent'], '#8ed8cf');
  }
});

test('all saved custom colors apply in either theme, including alpha channels and aliases', () => {
  const custom = { primaryColor: '#245a4a', accentColor: '#d5a84b', sidebarColor: 'rgba(52,115,95,0.8)',
    backgroundColor: '#f0f4ef', cardColor: 'rgba(255,255,255,0.7)', textColor: '#17281e' };
  for (const theme of ['light', 'dark'] as const) {
    const variables = appearanceColorVariables(theme, { ...defaultSettings, ...custom });
    const expected = {
      '--primary': custom.primaryColor, '--accent': custom.accentColor,
      '--nav': custom.sidebarColor, '--nav2': custom.backgroundColor, '--nav3': custom.primaryColor,
      '--bg': custom.backgroundColor, '--card': custom.cardColor,
      '--text': custom.textColor, '--ink': custom.textColor,
    };
    for (const [key, value] of Object.entries(expected)) assert.equal(variables[key], value);
  }
});

test('a changed color keeps unrelated theme defaults and resetting restores them', () => {
  const original = appearanceColorVariables('light', defaultSettings);
  const changed = appearanceColorVariables('light', { ...defaultSettings, primaryColor: '#245a4a' });
  assert.equal(changed['--primary'], '#245a4a');
  assert.equal(changed['--nav3'], '#245a4a');
  for (const key of ['--bg', '--card', '--nav', '--text', '--accent']) assert.equal(changed[key], original[key]);
  assert.deepEqual(appearanceColorVariables('light', defaultSettings), original);
});

test('legacy four-color presets and full saved palettes follow both theme variants', () => {
  for (const preset of appearancePresets) {
    const { primaryColor, accentColor, sidebarColor, backgroundColor } = preset.colors.light;
    const legacy = { primaryColor, accentColor, sidebarColor, backgroundColor };
    for (const saved of [legacy, { ...defaultSettings, ...legacy }, preset.colors.light, preset.colors.dark]) {
      assert.equal(findAppearancePreset(saved)?.id, preset.id);
      for (const theme of ['light', 'dark'] as const) {
        const variables = appearanceColorVariables(theme, saved);
        assert.equal(variables['--bg'], preset.colors[theme].backgroundColor);
        assert.equal(variables['--card'], preset.colors[theme].cardColor);
        assert.equal(variables['--text'], preset.colors[theme].textColor);
      }
    }
  }
});

test('custom card or text overrides prevent automatic preset normalization', () => {
  const custom = { ...appearancePresets[0].colors.light, cardColor: '#304455', textColor: '#aabbcc' };
  assert.equal(findAppearancePreset(custom), undefined);
  for (const theme of ['light', 'dark'] as const) {
    const variables = appearanceColorVariables(theme, custom);
    assert.equal(variables['--bg'], custom.backgroundColor);
    assert.equal(variables['--card'], custom.cardColor);
    assert.equal(variables['--text'], custom.textColor);
  }
});

test('every preset keeps readable text on page and translucent card backgrounds', () => {
  const rgb = (hex: string) => hex.slice(1).match(/../g)!.map(channel => parseInt(channel, 16));
  const luminance = (channels: number[]) => channels.map(channel => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  }).reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0);
  const contrast = (left: number[], right: number[]) => {
    const values = [luminance(left), luminance(right)].sort((a, b) => b - a);
    return (values[0] + 0.05) / (values[1] + 0.05);
  };
  for (const preset of appearancePresets) for (const theme of ['light', 'dark'] as const) {
    const colors = preset.colors[theme], page = rgb(colors.backgroundColor), text = rgb(colors.textColor);
    const cardParts = colors.cardColor.match(/^rgba\((\d+),(\d+),(\d+),([\d.]+)\)$/)!;
    assert.ok(cardParts);
    const alpha = Number(cardParts[4]);
    const card = cardParts.slice(1, 4).map((channel, index) => Number(channel) * alpha + page[index] * (1 - alpha));
    assert.ok(contrast(text, page) >= 4.5, `${preset.id} ${theme} page contrast`);
    assert.ok(contrast(text, card) >= 4.5, `${preset.id} ${theme} card contrast`);
    const variables = appearanceColorVariables(theme, colors);
    assert.ok(contrast(rgb(variables['--sidebar-foreground']), rgb(colors.sidebarColor)) >= 4.5, `${preset.id} ${theme} sidebar contrast`);
  }
});

test('sidebar foreground accounts for transparent backgrounds and default overrides stay absent', () => {
  for (const theme of ['light', 'dark'] as const) {
    const defaults = appearanceColorVariables(theme, defaultSettings);
    for (const key of ['--appearance-text', '--appearance-card', '--appearance-primary', '--appearance-accent', '--sidebar-foreground', '--sidebar-surface']) assert.equal(defaults[key], '');
    assert.equal(appearanceColorVariables(theme, { sidebarColor: '#ffffff' })['--sidebar-foreground'], '#000000');
    assert.equal(appearanceColorVariables(theme, { sidebarColor: '#000000' })['--sidebar-foreground'], '#ffffff');
    assert.equal(appearanceColorVariables(theme, { sidebarColor: 'rgba(0,0,0,0)' })['--sidebar-foreground'], theme === 'dark' ? '#ffffff' : '#000000');
  }
});

test('the exact previous default palette upgrades while a customized account stays unchanged', () => {
  const previousDefaults = [
    legacyColorDefaults,
    { ...defaultAppearanceColors.light, primaryColor: '#efb6a5', accentColor: '#6b9d90' },
    { ...defaultAppearanceColors.dark, primaryColor: '#efb6a5', accentColor: '#b5dfd1' },
  ];
  for (const previous of previousDefaults) {
    for (const theme of ['light', 'dark'] as const) assert.deepEqual(appearanceColorVariables(theme, previous), appearanceColorVariables(theme, {}));
  }
  const customized = appearanceColorVariables('dark', { ...legacyColorDefaults, primaryColor: '#245a4a' });
  assert.equal(customized['--primary'], '#245a4a');
  assert.equal(customized['--bg'], legacyColorDefaults.backgroundColor);
  const customizedPeach = appearanceColorVariables('dark', { ...previousDefaults[2], cardColor: '#182339' });
  assert.equal(customizedPeach['--primary'], '#efb6a5');
  assert.equal(customizedPeach['--accent'], '#b5dfd1');
  assert.equal(customizedPeach['--card'], '#182339');
});

test('legacy presets with white card defaults and dark blue text follow the dark and light variants', () => {
  const legacyGraphiteWithWhiteCards = {
    primaryColor: '#34475a',
    sidebarColor: '#263748',
    accentColor: '#73b5ad',
    backgroundColor: '#eef1f4',
    cardColor: '#ffffff',
    textColor: '#173044'
  };
  assert.equal(findAppearancePreset(legacyGraphiteWithWhiteCards)?.id, 'graphite');
  const dark = appearanceColorVariables('dark', legacyGraphiteWithWhiteCards);
  assert.equal(dark['--bg'], '#151b24');
  assert.equal(dark['--card'], 'rgba(31,41,55,0.94)');
  assert.equal(dark['--text'], '#f1f5f9');
  const light = appearanceColorVariables('light', legacyGraphiteWithWhiteCards);
  assert.equal(light['--bg'], '#eef1f4');
  assert.equal(light['--card'], 'rgba(255,255,255,0.94)');
  assert.equal(light['--text'], '#1f2937');
});
