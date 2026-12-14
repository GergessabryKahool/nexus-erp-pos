import type { Metadata } from 'next';
import { CustomerAccountPage } from '@/components/customer-pages';

export const metadata: Metadata = {
  title: 'حساب العميل',
  robots: { index: false, follow: false },
};

export default function Page() {
  return <CustomerAccountPage />;
}
