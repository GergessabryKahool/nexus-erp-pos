import type { MetadataRoute } from 'next';
import { siteBaseUrl } from '@/lib/seo';

export default function robots(): MetadataRoute.Robots {
  const origin = siteBaseUrl().origin;
  return {
    rules: [
      {
        userAgent: '*',
        allow: ['/book', '/reviews', '/license'],
        disallow: [
          '/api/',
          '/backend',
          '/operations',
          '/sales-portal',
          '/manage',
          '/customer',
          '/track',
          '/reservation',
          '/login',
          '/register',
        ],
      },
    ],
    sitemap: `${origin}/sitemap.xml`,
  };
}
