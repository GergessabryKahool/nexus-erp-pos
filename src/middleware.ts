import { NextRequest, NextResponse } from 'next/server';
import { trustedClientAddress, trustedForwardedValue } from '@/lib/security/trusted-client-address';
import { contentSecurityPolicy, createCspNonce } from '@/lib/security/content-security-policy';
import { checkIngressBody } from '@/lib/security/request-ingress';

const hits = new Map<string, { count: number; reset: number }>();
const WINDOW_MS = 60_000;
const LIMIT = 300;

export async function middleware(req: NextRequest) {
  if (req.nextUrl.pathname.startsWith('/_next/') || req.nextUrl.pathname === '/favicon.ico') return NextResponse.next();
  // Forwarded headers are only usable when the deployment declares the exact
  // number of trusted proxies. Never let an arbitrary client choose its key.
  const ip = trustedClientAddress(req.headers.get('x-forwarded-for'), process.env.TRUSTED_PROXY_HOPS);
  if (ip) {
    const now = Date.now();
    if (hits.size > 1000) for (const [key, entry] of hits) if (entry.reset < now) hits.delete(key);
    if (hits.size > 10_000 && !hits.has(ip)) return new NextResponse('Too Many Requests', { status: 429, headers: { 'Retry-After': '60', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
    const current = hits.get(ip);
    if (!current || now > current.reset) hits.set(ip, { count: 1, reset: now + WINDOW_MS });
    else {
      current.count += 1;
      if (current.count > LIMIT) return new NextResponse('Too Many Requests', { status: 429, headers: { 'Retry-After': '60', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
    }
  }
  const nonce = createCspNonce();
  const policy = contentSecurityPolicy(nonce, process.env.NODE_ENV !== 'production');
  const requestHeaders = new Headers(req.headers);
  // Never trust a client-supplied nonce or policy. Next.js reads these request
  // headers when it adds nonces to its framework/bootstrap scripts.
  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('Content-Security-Policy', policy);
  const bodyFailure = !['GET', 'HEAD'].includes(req.method) ? await checkIngressBody(req) : null;
  const res = bodyFailure
    ? NextResponse.json({ error: bodyFailure.error }, { status: bodyFailure.status, headers: { Connection: 'close' } })
    : NextResponse.next({ request: { headers: requestHeaders } });
  // Uploaded support files use a stricter response policy than HTML pages.
  // Middleware response headers otherwise replace the route's sandbox policy.
  const isSupportAttachment = req.method === 'GET' && /^\/api\/support\/[^/]+\/attachments\/[^/]+$/u.test(req.nextUrl.pathname);
  res.headers.set('Content-Security-Policy', isSupportAttachment ? "default-src 'none'; sandbox" : policy);
  const isCrawlerMetadata = req.nextUrl.pathname === '/robots.txt' || req.nextUrl.pathname === '/sitemap.xml';
  if (isCrawlerMetadata) {
    res.headers.set('Cache-Control', 'public, max-age=3600');
  } else if (!req.nextUrl.pathname.startsWith('/api/')) {
    res.headers.set('Cache-Control', 'private, no-store');
  }
  const noIndexPath = /^\/(?:api|backend|operations|sales-portal|manage|customer|track|reservation|login|register)(?:\/|$)/u.test(req.nextUrl.pathname);
  if (noIndexPath) {
    res.headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
  }
  const isCacheableApi = /^\/api\/(?:products\/[^/]+\/image|account\/avatar|system\/status|branding(?:\/(?:logo|favicon))?)$/u.test(req.nextUrl.pathname)
    && ['GET', 'HEAD'].includes(req.method);
  if (req.nextUrl.pathname.startsWith('/api/') && !isCacheableApi) res.headers.set('Cache-Control', 'no-store');
  res.headers.set('X-Content-Type-Options', 'nosniff');
  res.headers.set('X-Frame-Options', 'DENY');
  res.headers.set('X-XSS-Protection', '0');
  res.headers.set('Referrer-Policy', isSupportAttachment ? 'no-referrer' : 'strict-origin-when-cross-origin');
  res.headers.set('Permissions-Policy', 'camera=(self), microphone=(self), geolocation=(), payment=()');

  const forwardedProto = trustedForwardedValue(req.headers.get('x-forwarded-proto'), process.env.TRUSTED_PROXY_HOPS)?.toLowerCase();
  const isHttps = req.nextUrl.protocol === 'https:' || forwardedProto === 'https';
  if (isHttps) {
    res.headers.set('Strict-Transport-Security', 'max-age=63072000; includeSubDomains; preload');
  }

  return res;
}

export const config = { runtime: 'nodejs', matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'] };
