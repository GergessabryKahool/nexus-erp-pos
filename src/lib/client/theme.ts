export type SiteTheme = 'light' | 'dark';

/** Accept both older JSON preferences and plain values written by toggles. */
export function parseStoredTheme(value: string | null): SiteTheme {
  if (value === 'light' || value === 'dark') return value;
  try {
    const parsed: unknown = JSON.parse(value || 'null');
    return parsed === 'light' ? 'light' : 'dark';
  } catch { return 'dark'; }
}

export function readStoredTheme(): SiteTheme {
  try { return parseStoredTheme(localStorage.getItem('gerges-theme')); }
  catch { return 'dark'; }
}
