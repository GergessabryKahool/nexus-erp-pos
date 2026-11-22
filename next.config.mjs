import { fileURLToPath } from 'node:url';

/** @type {import('next').NextConfig} */
const nextConfig = {
  outputFileTracingRoot: fileURLToPath(new URL('.', import.meta.url)),
  distDir: process.env.NEXT_OUTPUT_DIR || '.next',
  allowedDevOrigins: ['192.168.1.5', '192.168.1.6', '192.168.1.*', 'localhost', '127.0.0.1'],
  reactStrictMode: true,
  poweredByHeader: false,
  // Middleware drains at most16MiB. Leave room for one oversized chunk so the
  // application rejects it rather than accepting a silently truncated clone.
  experimental: { middlewareClientMaxBodySize: 20 * 1024 * 1024 },
  async headers() {
    return [{ source: '/(.*)', headers: [
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'X-Frame-Options', value: 'DENY' },
      { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      { key: 'Permissions-Policy', value: 'camera=(self), microphone=(self), geolocation=(), payment=()' },
      { key: 'Cross-Origin-Opener-Policy', value: 'same-origin-allow-popups' },
      { key: 'Cross-Origin-Resource-Policy', value: 'same-origin' }
    ] }];
  }
};
export default nextConfig;
