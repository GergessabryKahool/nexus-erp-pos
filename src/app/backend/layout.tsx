import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'إدارة الخادم والصلاحيات',
  robots: { index: false, follow: false },
};

export default function BackendLayout({ children }: { children: React.ReactNode }) {
  return children;
}
