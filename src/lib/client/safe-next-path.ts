/**
 * Validates a post-login return path supplied through `?next=`.
 *
 * Only same-origin, absolute application paths are accepted. Anything that could be interpreted
 * by the browser as another origin (`//host`, `/\host`, `https:`), contains control characters,
 * or points back into the auth flow / API is rejected and replaced by the fallback. This prevents
 * open-redirect phishing through crafted login links.
 */
export function safeNextPath(value: string | null | undefined, fallback = '/'): string {
  if (typeof value !== 'string') return fallback;
  const candidate = value.trim();
  if (!candidate || candidate.length > 512) return fallback;
  if (!candidate.startsWith('/') || candidate.startsWith('//') || candidate.startsWith('/\\')) return fallback;
  if (/[\u0000-\u001f\u007f\\]/.test(candidate)) return fallback;
  let parsed: URL;
  try { parsed = new URL(candidate, 'http://nexus.invalid'); } catch { return fallback; }
  if (parsed.origin !== 'http://nexus.invalid') return fallback;
  const pathname = parsed.pathname.toLowerCase();
  if (pathname === '/login' || pathname === '/register' || pathname.startsWith('/api/') || pathname === '/api') return fallback;
  return parsed.pathname + parsed.search + parsed.hash;
}
