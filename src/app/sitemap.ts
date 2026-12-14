import type { MetadataRoute } from 'next';
import { siteBaseUrl } from '@/lib/seo';

export default function sitemap(): MetadataRoute.Sitemap {
  const origin = siteBaseUrl().origin;
  return [
    { url: `${origin}/book`, changeFrequency: 'weekly', priority: 0.8 },
    { url: `${origin}/reviews`, changeFrequency: 'daily', priority: 0.7 },
    { url: `${origin}/license`, changeFrequency: 'monthly', priority: 0.5 },
  ];
}
