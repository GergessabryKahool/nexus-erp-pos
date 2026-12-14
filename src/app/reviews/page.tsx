import type { Metadata } from 'next';
import { PublicReviewsPage } from '@/components/customer-pages';

export const metadata: Metadata = {
  title: 'آراء وتقييمات العملاء',
  description: 'اطّلع على تقييمات العملاء وشارك تجربتك عبر Nexus POS.',
  alternates: { canonical: '/reviews' },
};

export default function Page() {
  return <PublicReviewsPage />;
}
