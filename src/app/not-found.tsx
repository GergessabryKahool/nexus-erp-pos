import Link from 'next/link';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'الصفحة غير موجودة | Page not found',
  robots: { index: false, follow: false },
};

export default function NotFound() {
  return (
    <main className="app-boundary" dir="rtl" lang="ar">
      <section className="app-boundary-card" role="alert" aria-labelledby="not-found-title">
        <div className="app-boundary-code" aria-hidden="true">404</div>
        <h1 id="not-found-title">الصفحة غير موجودة</h1>
        <p>الرابط الذي فتحته غير صحيح أو تم نقله. يمكنك العودة إلى لوحة التحكم ومتابعة العمل.</p>
        <p className="app-boundary-en" lang="en" dir="ltr">The page you requested does not exist or has moved.</p>
        <div className="app-boundary-actions">
          <Link className="primary" href="/">العودة إلى النظام · Back to dashboard</Link>
          <Link href="/login">تسجيل الدخول · Sign in</Link>
        </div>
      </section>
    </main>
  );
}
