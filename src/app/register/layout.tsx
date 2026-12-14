import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'إنشاء حساب',
  description: 'إنشاء حساب مستخدم في نظام Nexus POS.',
  robots: { index: false, follow: false },
};

export default function RegisterLayout({ children }: { children: React.ReactNode }) {
  return children;
}
