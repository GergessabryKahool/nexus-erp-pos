import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Nexus POS — لوحة التحكم ونقطة البيع',
  robots: { index: false, follow: false },
};

export { default } from '@/features/retail/home';
