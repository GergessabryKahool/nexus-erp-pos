'use client';
import { useEffect } from 'react';

// Last-resort boundary used when the root layout itself fails. It replaces <html>, so it cannot rely
// on the application stylesheets and uses self-contained inline styles.
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error('Global error boundary', error.digest || error.name); }, [error]);
  const button = { minHeight: 44, padding: '10px 18px', borderRadius: 14, font: 'inherit', fontWeight: 700, cursor: 'pointer', border: '1px solid rgba(148,163,184,.4)', background: 'transparent', color: 'inherit', textDecoration: 'none', display: 'inline-flex', alignItems: 'center' } as const;
  return (
    <html lang="ar" dir="rtl">
      <body style={{ margin: 0, minHeight: '100dvh', display: 'grid', placeItems: 'center', padding: 16, background: '#0b1220', color: '#e2e8f0', fontFamily: 'system-ui, Tahoma, Arial, sans-serif' }}>
        <main role="alert" style={{ width: 'min(520px, 100%)', textAlign: 'center', display: 'grid', gap: 14, padding: 28, borderRadius: 24, border: '1px solid rgba(148,163,184,.28)', background: 'rgba(15,23,42,.85)' }}>
          <h1 style={{ margin: 0, fontSize: '1.4rem' }}>تعذر تشغيل النظام</h1>
          <p style={{ margin: 0, lineHeight: 1.7, opacity: 0.85 }}>حدث خطأ أثناء تحميل الواجهة. أعد المحاولة أو حدّث الصفحة.</p>
          <p lang="en" dir="ltr" style={{ margin: 0, opacity: 0.7, fontSize: '.9rem' }}>The application failed to load. Please try again.</p>
          <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
            <button type="button" onClick={() => reset()} style={{ ...button, background: '#0891b2', borderColor: 'transparent', color: '#fff' }}>إعادة المحاولة · Try again</button>
            <a href="/" style={button}>الصفحة الرئيسية · Home</a>
          </div>
          {error.digest && <small style={{ fontFamily: 'monospace', opacity: 0.6 }}>Ref: {error.digest}</small>}
        </main>
      </body>
    </html>
  );
}
