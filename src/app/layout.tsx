import type { Metadata } from 'next';
import { Cairo } from 'next/font/google';
import { headers } from 'next/headers';
import { siteBaseUrl } from '@/lib/seo';
import './globals.css';
import './styles/global-dark.css';
import './styles/desco-shell.css';
import './styles/standalone-dark.css';
import './styles/public-dark.css';
import './styles/ui-motion.css';
import './styles/ui-ux.css';
import './styles/liquid-glass.css';
import './styles/liquid-gate.css';
import './styles/liquid-dialogs.css';
import './styles/interaction-motion.css';
import './styles/shell-motion.css';
import './styles/liquid-effects.css';
import './styles/readability.css';
import './styles/utilities.css';
import './styles/boundaries.css';
import AppOverlays from '@/components/app-overlays';
import { CspNonceProvider } from '@/components/csp-nonce';

export const dynamic = 'force-dynamic';

const cairo = Cairo({
  subsets: ['arabic', 'latin'],
  weight: ['400', '600', '700', '800'],
  variable: '--font-cairo',
  display: 'swap',
});

export const metadata: Metadata = {
  metadataBase: siteBaseUrl(),
  title: {
    default: 'Nexus POS — Retail & Restaurant',
    template: '%s | Nexus POS',
  },
  description: 'نظام Nexus POS السحابي والمحلي لإدارة المبيعات والمخزون والمحاسبة والمطاعم والطلبات أونلاين.',
  alternates: { canonical: '/' },
  openGraph: {
    type: 'website',
    siteName: 'Nexus POS',
    locale: 'ar_EG',
    title: 'Nexus POS — Retail & Restaurant',
    description: 'نظام Nexus POS لإدارة المبيعات والمخزون والمحاسبة والمطاعم.',
    images: [{ url: '/icon.svg', width: 512, height: 512, alt: 'Nexus POS' }],
  },
  twitter: {
    card: 'summary',
    title: 'Nexus POS — Retail & Restaurant',
    description: 'نظام Nexus POS لإدارة المبيعات والمخزون والمحاسبة والمطاعم.',
  },
  icons: {
    icon: [
      { url: '/icon.svg', type: 'image/svg+xml' },
      { url: '/favicon.ico' }
    ],
    shortcut: '/icon.svg',
    apple: '/icon.svg',
  }
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const nonce = (await headers()).get('x-nonce') || undefined;
  return (
    <html lang="ar" dir="rtl" data-theme="dark" className={cairo.variable} suppressHydrationWarning>
      <head>
        <script
          nonce={nonce}
          suppressHydrationWarning
          dangerouslySetInnerHTML={{
            __html: `(function(){
              try {
                var theme = localStorage.getItem('gerges-theme');
                if (theme !== 'light' && theme !== 'dark') theme = JSON.parse(theme || 'null');
                if (theme !== 'light' && theme !== 'dark') theme = 'dark';
                document.documentElement.dataset.theme = theme;
              } catch (e) {}
            })();`,
          }}
        />
      </head>
      <body className="liquid-ui">
        <CspNonceProvider nonce={nonce}>
        {children}
        <AppOverlays />
        </CspNonceProvider>
      </body>
    </html>
  );
}
