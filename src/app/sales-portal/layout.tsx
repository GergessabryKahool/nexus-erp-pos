import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'بوابة المبيعات والشحن',
  robots: { index: false, follow: false },
};

export default function SalesPortalLayout({ children }: { children: React.ReactNode }) {
  return children;
}
