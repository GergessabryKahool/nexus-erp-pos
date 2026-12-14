import type { Metadata } from 'next';
import { CustomerReviewModerationPage } from '@/components/customer-pages';

export const metadata: Metadata = {
  title: 'إدارة تقييمات العملاء',
  robots: { index: false, follow: false },
};

export default function Page() {
  return <CustomerReviewModerationPage />;
}
