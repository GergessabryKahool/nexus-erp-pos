import type { Metadata } from 'next';
import { headers } from 'next/headers';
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

export const metadata: Metadata = {
  title: 'Nexus ERP POS — Retail & Restaurant',
  description: 'Nexus server-backed retail, inventory, accounting and restaurant management system',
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
    <html lang="ar" dir="rtl" data-theme="dark" suppressHydrationWarning>
      <head>
        <script
          nonce={nonce}
          suppressHydrationWarning
          dangerouslySetInnerHTML={{
            __html: `(function(){
              try {
                var theme = localStorage.getItem('nexus-theme');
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
