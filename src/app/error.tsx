'use client';
import { useEffect } from 'react';

// Route-level error boundary: keeps the root layout (theme, fonts, overlays) and offers recovery
// without exposing stack traces or server details to the user.
export default function RouteError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production') {
      console.error('Route error boundary', error.digest || error.name, error.message);
    } else {
      console.error('Route error boundary', error.digest || 'ERR_ROUTE_BOUNDARY');
    }
    const isChunkError = error.name === 'ChunkLoadError' || /Loading chunk|dynamically imported module|Failed to fetch/i.test(error.message || '');
    if (isChunkError && typeof window !== 'undefined') {
      try {
        const key = 'gerges_chunk_recovery_at';
        const last = Number(sessionStorage.getItem(key) || '0');
        if (Date.now() - last > 15000) {
          sessionStorage.setItem(key, String(Date.now()));
          window.location.reload();
        }
      } catch {}
    }
  }, [error]);
  const handleRetry = () => {
    const isChunkError = error.name === 'ChunkLoadError' || /Loading chunk|dynamically imported module/i.test(error.message || '');
    if (isChunkError && typeof window !== 'undefined') {
      window.location.reload();
      return;
    }
    reset();
  };
  return (
    <main className="app-boundary" dir="rtl" lang="ar">
      <section className="app-boundary-card" role="alert" aria-labelledby="route-error-title">
        <div className="app-boundary-code" aria-hidden="true">!</div>
        <h1 id="route-error-title">حدث خطأ غير متوقع</h1>
        <p>لم يتم حفظ أي تغيير لم يظهر تأكيده. أعد المحاولة، وإذا تكرر الخطأ تواصل مع مسؤول النظام.</p>
        <p className="app-boundary-en" lang="en" dir="ltr">Something went wrong while displaying this page. Unconfirmed changes were not saved.</p>
        <div className="app-boundary-actions">
          <button type="button" className="primary" onClick={handleRetry}>إعادة المحاولة · Try again</button>
          <a href="/" onClick={e => { e.preventDefault(); window.location.assign('/'); }}>العودة إلى النظام · Back to dashboard</a>
        </div>
        {error.digest && <span className="app-boundary-ref">Ref: {error.digest}</span>}
      </section>
    </main>
  );
}
