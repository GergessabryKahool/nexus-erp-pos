import type { Metadata } from 'next';
import Link from 'next/link';
import { ShieldCheck, Terminal, ArrowRight, KeyRound, Globe, Cpu } from 'lucide-react';

export const metadata: Metadata = {
  title: 'دليل الترخيص والتفعيل',
  description: 'خطوات تفعيل وتأمين نسخة Nexus POS بأمان.',
  alternates: { canonical: '/license' },
};

export default function LicenseGuidePage() {
  return (
    <div className="glassy-auth-container" dir="rtl">
      {/* 3D Flowing Ribbon Waves & Cyan Ambient Glow */}
      <div className="glassy-bg-art" aria-hidden="true">
        <div className="wave-layer wave-1" />
        <div className="wave-layer wave-2" />
        <div className="wave-layer wave-3" />
        <div className="radial-glow glow-cyan" />
        <div className="radial-glow glow-blue" />
      </div>

      <div className="glass-card-wrapper max-w-3xl w-full relative z-10 p-4">
        {/* Top-Left Signature Neon Cyan Curved Bracket */}
        <div className="corner-bracket-top-left" />

        {/* Bottom-Right Futuristic Geometric Cutout Accent */}
        <div className="corner-bracket-bottom-right" />

        <div className="glass-card text-right">
          {/* Top Bar: System Status Badge */}
          <div className="glass-card-topbar">
            <div className="glass-badge">
              <span className="badge-dot" />
              <span>Nexus POS • دليل الأمان والترخيص</span>
            </div>

            <Link href="/" className="cyan-link text-xs flex items-center gap-1">
              <span>العودة للنظام</span>
              <ArrowRight size={13} className="rotate-180" />
            </Link>
          </div>

          {/* Header */}
          <div className="glass-card-header text-center">
            <h1 className="glass-title">
              الترخيص <span className="cyan-gradient-text">والتفعيل الرقمي</span>
            </h1>
            <p className="glass-subtitle">
              دليل شامل لإعداد وتفعيل تراخيص الخوادم والأجهزة المشفرة بنظام التوقيع الرقمي.
            </p>
          </div>

          {/* Guide Sections */}
          <div className="flex flex-col gap-5 mt-4 text-slate-200">
            {/* Step 1 */}
            <div className="cyber-terminal-card">
              <div className="flex items-center gap-2 mb-2 text-cyan-400 font-bold">
                <ShieldCheck size={18} />
                <h2>١. خطوات تفعيل الموقع للمرة الأولى</h2>
              </div>
              <ol className="list-decimal list-inside text-sm space-y-2 text-slate-300 leading-relaxed pr-2">
                <li>على خادم التطبيق، اضبط <code className="text-cyan-300 font-mono">LICENSE_ENFORCEMENT=required</code> والمفتاح العام وسراً فريداً لهذا التثبيت.</li>
                <li>افتح الموقع، وستظهر شاشة التفعيل تلقائيًا وبها بصمة هذه النسخة.</li>
                <li>انسخ البصمة بنقرة واحدة وشاركها مع مسؤول إصدار التراخيص عبر واتساب.</li>
                <li>أدخل كود التفعيل الرقمي الموقّع واضغط على <strong>تحقق وفعّل النظام الآن</strong> لفتح النظام فوراً.</li>
              </ol>
            </div>

            {/* Step 2 */}
            <div className="cyber-terminal-card">
              <div className="flex items-center gap-2 mb-2 text-cyan-400 font-bold">
                <Terminal size={18} />
                <h2>٢. أوامر توليد وإصدار التراخيص (CLI Commands)</h2>
              </div>
              <p className="text-xs text-slate-400 mb-2">أمر توليد زوج المفاتيح المشفرة على جهاز إصدار موثوق:</p>
              <div className="cyber-terminal-code text-xs text-left">
                npm run license:keygen -- --private-key-path &quot;C:\Licenses\private.pem&quot; --public-key-path &quot;C:\Licenses\public.pem&quot;
              </div>

              <p className="text-xs text-slate-400 mb-2 mt-3">أمر إصدار كود التفعيل باستخدام بصمة النسخة وتاريخ الانتهاء:</p>
              <div className="cyber-terminal-code text-xs text-left">
                npm run license:issue -- --private-key-path &quot;C:\Licenses\private.pem&quot; --fingerprint &quot;&lt;بصمة_التثبيت&gt;&quot; --expires-at &quot;2027-12-31T23:59:59.000Z&quot;
              </div>
            </div>

            {/* Quick Actions */}
            <div className="flex justify-between items-center pt-2">
              <Link href="/" className="glass-primary-btn !w-auto !px-6 text-sm">
                <span>العودة إلى النظام</span>
              </Link>

              <Link href="/backend" className="cyan-link text-xs">
                <span>إدارة النظام</span>
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
