import type { Settings } from './models';
import { defaultSettings } from './utilities';
import { appearanceColorKeys, appearancePresets, defaultAppearanceColors as themeColors, type AppearancePreset } from './appearance-presets';

type ColorKey = 'primaryColor' | 'accentColor' | 'sidebarColor' | 'backgroundColor' | 'cardColor' | 'textColor';
type ColorSettings = Pick<Settings, ColorKey>;

export const legacyColorDefaults: ColorSettings = {
  primaryColor: '#1d4ed8', accentColor: '#60a5fa', sidebarColor: 'rgba(13, 20, 36, 0.92)',
  backgroundColor: '#090d16', cardColor: 'rgba(15, 23, 42, 0.78)', textColor: '#f8fafc',
};

export const legacyBlueDefaults: ColorSettings = {
  primaryColor: '#104b60', accentColor: '#f4b620', sidebarColor: '#1f647a',
  backgroundColor: '#edf1f3', cardColor: '#ffffff', textColor: '#173044',
};

const legacyPeachPalettes: Record<'light' | 'dark', ColorSettings> = {
  dark: {
    primaryColor: '#efb6a5', accentColor: '#b5dfd1', sidebarColor: 'rgba(30, 46, 78, 0.82)',
    backgroundColor: '#0c1428', cardColor: 'rgba(39, 51, 77, 0.56)', textColor: '#f5f5fa',
  },
  light: {
    primaryColor: '#efb6a5', accentColor: '#6b9d90', sidebarColor: 'rgba(255, 255, 255, 0.96)',
    backgroundColor: '#faf9f7', cardColor: 'rgba(255, 255, 255, 0.94)', textColor: '#1c1917',
  },
};

const defaultCardColors = new Set<string>([
  defaultSettings.cardColor,
  legacyColorDefaults.cardColor,
  legacyBlueDefaults.cardColor,
  '#ffffff',
  '#fff',
  'rgba(255,255,255,0.94)',
  'rgba(255, 255, 255, 0.94)',
  'rgba(255,255,255,0.96)',
  'rgba(255, 255, 255, 0.96)',
  'rgba(15, 23, 42, 0.78)',
  'rgba(39, 51, 77, 0.56)',
  ...appearancePresets.flatMap(p => [p.colors.light.cardColor, p.colors.dark.cardColor]),
]);

const defaultTextColors = new Set<string>([
  defaultSettings.textColor,
  legacyColorDefaults.textColor,
  legacyBlueDefaults.textColor,
  '#173044',
  '#1f2937',
  '#1c1917',
  '#17281e',
  '#f8fafc',
  '#f5f5fa',
  ...appearancePresets.flatMap(p => [p.colors.light.textColor, p.colors.dark.textColor]),
]);

export function findAppearancePreset(settings: Partial<ColorSettings>): AppearancePreset | undefined {
  return appearancePresets.find(preset => {
    // Complete saved palettes follow the selected theme on later theme toggles.
    if (Object.values(preset.colors).some(colors => appearanceColorKeys.every(key => settings[key] === colors[key]))) return true;
    // Older controls saved four colors and left cards/text at their defaults.
    // Normalize only that exact signature; custom card/text choices stay intact.
    const matchesFour = (variant: 'light' | 'dark') =>
      (['primaryColor', 'accentColor', 'sidebarColor', 'backgroundColor'] as const).every(key => settings[key] === preset.colors[variant][key]);
    const cardIsDefault = settings.cardColor === undefined || defaultCardColors.has(settings.cardColor);
    const textIsDefault = settings.textColor === undefined || defaultTextColors.has(settings.textColor);
    return (matchesFour('light') || matchesFour('dark')) && cardIsDefault && textIsDefault;
  });
}

function rgba(value: string): number[] {
  if (/^#[\da-f]{6}$/i.test(value)) return [...value.slice(1).match(/../g)!.map(channel => parseInt(channel, 16)), 1];
  const channels = value.match(/[\d.]+/g)?.map(Number);
  return channels && channels.length >= 3 ? [...channels.slice(0, 3), channels[3] ?? 1] : [0, 0, 0, 0];
}

function foreground(background: string, canvas: string, fallback: string): string {
  const blend = (top: number[], bottom: number[]) => top.slice(0, 3).map((channel, index) => channel * top[3] + bottom[index] * (1 - top[3]));
  const page = [...blend(rgba(canvas), rgba(fallback)), 1];
  const light = blend(rgba(background), page).map(channel => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  }).reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0);
  return 1.05 / (light + 0.05) >= (light + 0.05) / 0.05 ? '#ffffff' : '#000000';
}

export function appearanceColorVariables(theme: 'light' | 'dark', settings: Partial<ColorSettings>): Record<string, string> {
  // Earlier versions auto-saved the whole default palette. Upgrade that exact
  // signature while preserving any individually customized account colors.
  if (appearanceColorKeys.every(key => settings[key] === legacyColorDefaults[key])) settings = {};
  if (appearanceColorKeys.every(key => settings[key] === legacyBlueDefaults[key])) settings = {};
  if (Object.values(legacyPeachPalettes).some(colors => appearanceColorKeys.every(key => settings[key] === colors[key]))) settings = {};
  const preset = findAppearancePreset(settings);
  const colors = { ...(preset ? preset.colors[theme] : themeColors[theme]) };
  if (!preset) {
    for (const key of Object.keys(colors) as ColorKey[]) {
      const value = settings[key];
      // Complete settings are auto-saved, including untouched default colors.
      // Keep those theme-aware; only a changed color overrides the selected theme.
      const isUntouched = value === defaultSettings[key] || value === themeColors.light[key] || value === themeColors.dark[key];
      if (value && !isUntouched) colors[key] = value;
    }
  }
  const isCustomized = (key: ColorKey) => {
    if (preset) return true;
    const value = settings[key];
    return Boolean(value && value !== defaultSettings[key] && value !== themeColors.light[key] && value !== themeColors.dark[key]);
  };
  const sidebarForeground = isCustomized('sidebarColor') ? foreground(colors.sidebarColor, colors.backgroundColor, themeColors[theme].backgroundColor) : '';
  return {
    '--primary': colors.primaryColor, '--accent': colors.accentColor,
    '--nav': colors.sidebarColor, '--nav2': colors.backgroundColor, '--nav3': colors.primaryColor,
    '--bg': colors.backgroundColor, '--card': colors.cardColor,
    '--text': colors.textColor, '--ink': colors.textColor,
    // Empty values remove these inline overrides, retaining each component's
    // existing theme-specific fallback until the account customizes that role.
    '--appearance-text': isCustomized('textColor') ? colors.textColor : '',
    '--appearance-card': isCustomized('cardColor') ? colors.cardColor : '',
    '--appearance-primary': isCustomized('primaryColor') ? colors.primaryColor : '',
    '--appearance-accent': isCustomized('accentColor') ? colors.accentColor : '',
    '--sidebar-foreground': sidebarForeground,
    '--sidebar-surface': sidebarForeground ? sidebarForeground === '#ffffff' ? 'rgba(0,0,0,0.14)' : 'rgba(255,255,255,0.25)' : '',
    '--primary-foreground': foreground(colors.primaryColor, colors.backgroundColor, themeColors[theme].backgroundColor),
  };
}
