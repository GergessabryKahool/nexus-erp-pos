import { trustedForwardedValue } from '@/lib/security/trusted-client-address';

export function shouldUseSecureCookie(request: Request, environment = process.env.NODE_ENV): boolean {
  if (environment === 'production') return true;
  if (process.env.COOKIE_SECURE === 'true') return true;
  if (process.env.COOKIE_SECURE === 'false') return false;
  const forwardedProto = trustedForwardedValue(request.headers.get('x-forwarded-proto'), process.env.TRUSTED_PROXY_HOPS)?.toLowerCase();
  return forwardedProto === 'https' || new URL(request.url).protocol === 'https:';
}

export function authCookieOptions(request: Request, maxAge: number) {
  return { httpOnly: true, secure: shouldUseSecureCookie(request), sameSite: 'strict' as const, path: '/', maxAge };
}
