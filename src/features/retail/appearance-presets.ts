import type { Settings } from './models';

export const appearanceColorKeys = ['primaryColor', 'accentColor', 'sidebarColor', 'backgroundColor', 'cardColor', 'textColor'] as const;
export type AppearanceColors = Pick<Settings, typeof appearanceColorKeys[number]>;
export type AppearancePreset = {
  id: string; ar: string; en: string;
  colors: Record<'light' | 'dark', AppearanceColors>;
};

export const defaultAppearanceColors: Record<'light' | 'dark', AppearanceColors> = {
  dark: {
    primaryColor: '#9bbcff', accentColor: '#8ed8cf', sidebarColor: 'rgba(30, 46, 78, 0.82)',
    backgroundColor: '#0c1428', cardColor: 'rgba(39, 51, 77, 0.56)', textColor: '#f5f5fa',
  },
  light: {
    primaryColor: '#4266d5', accentColor: '#287c80', sidebarColor: 'rgba(255, 255, 255, 0.96)',
    backgroundColor: '#faf9f7', cardColor: 'rgba(255, 255, 255, 0.94)', textColor: '#1c1917',
  },
};

export const appearancePresets: readonly AppearancePreset[] = [
  {
    id: 'blue', ar: 'أزرق هادئ', en: 'Calm blue',
    colors: {
      light: { primaryColor: '#104b60', sidebarColor: '#1f647a', accentColor: '#f4b620', backgroundColor: '#edf1f3', cardColor: 'rgba(255,255,255,0.94)', textColor: '#173044' },
      dark: { primaryColor: '#104b60', sidebarColor: '#1f647a', accentColor: '#f4b620', backgroundColor: '#0d1824', cardColor: 'rgba(20,36,53,0.94)', textColor: '#e7f1fa' },
    },
  },
  {
    id: 'green', ar: 'أخضر طبيعي', en: 'Natural green',
    colors: {
      light: { primaryColor: '#245a4a', sidebarColor: '#34735f', accentColor: '#d5a84b', backgroundColor: '#f0f4ef', cardColor: 'rgba(255,255,255,0.94)', textColor: '#17281e' },
      dark: { primaryColor: '#245a4a', sidebarColor: '#34735f', accentColor: '#d5a84b', backgroundColor: '#0e1c17', cardColor: 'rgba(22,43,34,0.94)', textColor: '#edf7f0' },
    },
  },
  {
    id: 'graphite', ar: 'رمادي أنيق', en: 'Soft graphite',
    colors: {
      light: { primaryColor: '#34475a', sidebarColor: '#263748', accentColor: '#73b5ad', backgroundColor: '#eef1f4', cardColor: 'rgba(255,255,255,0.94)', textColor: '#1f2937' },
      dark: { primaryColor: '#34475a', sidebarColor: '#263748', accentColor: '#73b5ad', backgroundColor: '#151b24', cardColor: 'rgba(31,41,55,0.94)', textColor: '#f1f5f9' },
    },
  },
];
