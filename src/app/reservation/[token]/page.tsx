import type { Metadata } from 'next';
import { PublicStatusPage } from '@/components/customer-pages';

export const metadata: Metadata = {
  title: 'متابعة الحجز',
  robots: { index: false, follow: false },
};

export default function Page() {
  return <PublicStatusPage kind="reservation" />;
}
