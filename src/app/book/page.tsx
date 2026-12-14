import type { Metadata } from 'next';
import { PublicReservationPage } from '@/components/customer-pages';

export const metadata: Metadata = {
  title: 'حجز الطاولات أونلاين',
  description: 'احجز طاولتك أونلاين بسرعة عبر بوابة حجوزات Nexus POS.',
  alternates: { canonical: '/book' },
};

export default function Page() {
  return <PublicReservationPage />;
}
