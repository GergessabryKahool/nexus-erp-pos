import type { Metadata } from 'next';
import { CustomerLoginPage } from '@/components/customer-pages';

export const metadata: Metadata = {
  title: 'دخول العميل',
  robots: { index: false, follow: false },
};

export default function Page() {
  return <CustomerLoginPage />;
}
