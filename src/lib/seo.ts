export function siteBaseUrl(): URL {
  const raw = (process.env.APP_BASE_URL || '').trim();
  if (raw) {
    try {
      return new URL(raw);
    } catch {
      // Fall back when APP_BASE_URL is unset or malformed in local development.
    }
  }
  return new URL('http://localhost:3000');
}
