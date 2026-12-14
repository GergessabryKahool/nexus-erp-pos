import type { Metadata } from 'next';
import { DigitalReceiptPage } from '@/components/customer-pages';

export const metadata: Metadata = {
  title: 'الإيصال الإلكتروني',
  robots: { index: false, follow: false },
};

export default function Page() {
  return <DigitalReceiptPage />;
}
