import type { Metadata, Viewport } from 'next';
import { Cairo } from 'next/font/google';
import { headers } from 'next/headers';
import { siteBaseUrl } from '@/lib/seo';
import { getPublicBrandingSafe } from '@/lib/server/branding';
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

export async function generateViewport(): Promise<Viewport> {
  const branding = await getPublicBrandingSafe();
  return {
    themeColor: branding.brandThemeColor || '#0284c7',
  };
}

export async function generateMetadata(): Promise<Metadata> {
  const branding = await getPublicBrandingSafe();
  const titleDefault = branding.browserTitle || `${branding.company} — Retail & Restaurant`;
  const description = branding.brandTagline || 'نظام Nexus POS السحابي والمحلي لإدارة المبيعات والمخزون والمحاسبة والمطاعم والطلبات أونلاين.';
  const icons: Metadata['icons'] = branding.hasCustomFavicon
    ? {
        icon: [{ url: branding.faviconUrl, type: 'image/png', sizes: '128x128' }],
        shortcut: branding.faviconUrl,
        apple: branding.faviconUrl,
      }
    : {
        icon: [
          { url: '/icon.svg', type: 'image/svg+xml' },
          { url: '/favicon.ico', sizes: 'any' },
        ],
        shortcut: '/favicon.ico',
        apple: '/apple-touch-icon.png',
      };

  return {
    metadataBase: siteBaseUrl(),
    title: {
      default: titleDefault,
      template: `%s | ${branding.company}`,
    },
    description,
    alternates: { canonical: '/' },
    openGraph: {
      type: 'website',
      siteName: branding.company,
      locale: 'ar_EG',
      title: titleDefault,
      description,
      images: [{ url: branding.logoUrl || '/icon.svg', width: 512, height: 512, alt: branding.company }],
    },
    twitter: {
      card: 'summary',
      title: titleDefault,
      description,
    },
    icons,
  };
}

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
