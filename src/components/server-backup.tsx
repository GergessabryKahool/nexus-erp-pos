'use client';

import { useEffect, useState } from 'react';
import { serverApi } from '@/lib/client-api';
import { Database, Download, FileJson, CheckCircle2, Clock } from 'lucide-react';

interface BackupStatus {
  configured: boolean;
  lastExport: string | null;
  maxArchiveMB: number;
}

export default function ServerBackup({ lang }: { lang: 'ar' | 'en' }) {
  const ar = lang === 'ar';
  const [data, setData] = useState<BackupStatus | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [statusLoading, setStatusLoading] = useState(true);

  const load = () => {
    setStatusLoading(true); setError('');
    return serverApi<BackupStatus>('/api/admin/backup')
      .then(setData)
      .catch(cause => setError(cause instanceof Error ? cause.message : 'تعذر فحص حالة النسخ الاحتياطي.'))
      .finally(() => setStatusLoading(false));
  };

  useEffect(() => {
    void load();
  }, []);

  async function downloadBackup(format: 'dump' | 'json') {
    if (busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const response = await fetch('/api/admin/backup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ format })
      });

      if (!response.ok) {
        const body = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error || 'تعذر تجهيز النسخة الاحتياطية.');
      }

      const disposition = response.headers.get('content-disposition') || '';
      const serverFilename = /filename="([^"]+)"/i.exec(disposition)?.[1];
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const dateStr = new Date().toISOString().slice(0, 10);
      a.href = url;
      a.download = serverFilename || (format === 'json' ? `nexus-erp-pos-${dateStr}-snapshot.json` : `nexus-erp-pos-${dateStr}.dump`);
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);

      setNotice(ar ? 'تم تجهيز وتنزيل النسخة الاحتياطية بنجاح.' : 'Backup downloaded successfully.');
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'تعذر تصدير النسخة الاحتياطية.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page" dir={ar ? 'rtl' : 'ltr'}>
      <div className="page-title">
        <div>
          <h1>{ar ? 'النسخ الاحتياطي لقاعدة البيانات' : 'Database Backup & Snapshots'}</h1>
          <p>{ar ? 'تصدير وأرشفة جميع بيانات وسجلات النظام لحمايتها من الفقدان' : 'Export and archive system data to prevent loss'}</p>
        </div>
      </div>

      {error && <div className="server-error" role="alert">{error}</div>}
      {notice && <div className="server-success" role="status"><CheckCircle2 size={16} /><span>{notice}</span></div>}
      {statusLoading && <p role="status">{ar ? 'جارٍ فحص جاهزية النسخ الاحتياطي…' : 'Checking backup availability…'}</p>}
      {!statusLoading && error && <button type="button" disabled={busy} onClick={() => void load()}>{ar ? 'إعادة فحص جاهزية النسخ' : 'Retry checking backup status'}</button>}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))', gap: 16, marginTop: 16 }}>
        {/* PostgreSQL Binary Dump Card */}
        <section className="card" style={{ padding: 20 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
            <Database size={24} color="#104b60" />
            <h3 style={{ margin: 0 }}>{ar ? 'أرشيف PostgreSQL الكامل (.dump)' : 'PostgreSQL Archive (.dump)'}</h3>
          </div>
          <p style={{ color: 'var(--text-muted, #94a3b8)', fontSize: 14 }}>
            {ar
              ? 'تصدير ثنائي مضغوط عبر pg_dump يشمل الجداول، الفهارس، والقيود. مثالي للاستعادة الكاملة على أي خادم قاعدة بيانات.'
              : 'Binary compressed archive using pg_dump. Ideal for full server restores.'}
          </p>
          <div style={{ margin: '14px 0', fontSize: 13, color: 'var(--text-soft, #cbd5e1)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
              <Clock size={15} />
              <span>{ar ? 'آخر تصدير: ' : 'Last export: '}<b>{data?.lastExport ? new Date(data.lastExport).toLocaleString(ar ? 'ar-EG' : 'en-US') : (ar ? 'لا يوجد' : 'None')}</b></span>
            </div>
            <div>{ar ? `الحد الأقصى للملف: ${data?.maxArchiveMB ?? 64} ميجابايت` : `Maximum file size: ${data?.maxArchiveMB ?? 64} MB`}</div>
          </div>
          <button
            className="primary"
            style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}
            disabled={!data?.configured || busy || statusLoading}
            onClick={() => void downloadBackup('dump')}
          >
            <Download size={16} />
            <span>{busy ? (ar ? 'جارٍ التجهيز…' : 'Preparing…') : (ar ? 'تنزيل ملف .dump' : 'Download .dump')}</span>
          </button>
          {data && !data.configured && (
            <p style={{ color: '#e53e3e', fontSize: 12, marginTop: 8 }}>
              {ar ? 'أداة النسخ الكامل غير متاحة؛ يلزم إعدادها قبل الاعتماد على استعادة قاعدة البيانات.' : 'Full backup is unavailable. Configure it before relying on database recovery.'}
            </p>
          )}
        </section>

        {/* JSON Full Snapshot Card */}
        <section className="card" style={{ padding: 20 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
            <FileJson size={24} color="#f4b620" />
            <h3 style={{ margin: 0 }}>{ar ? 'تصدير بيانات الأعمال (JSON)' : 'Business Data Export (JSON)'}</h3>
          </div>
          <p style={{ color: 'var(--text-muted, #94a3b8)', fontSize: 14 }}>
            {ar
              ? 'تصدير بيانات المنتجات والمبيعات والمشتريات والمخزون للتحليل. لاستعادة النظام بالكامل استخدم أرشيف PostgreSQL.'
              : 'Export products, sales, purchasing and inventory for analysis. Use a PostgreSQL archive to restore the full system.'}
          </p>
          <div style={{ margin: '14px 0', fontSize: 13, color: 'var(--text-soft, #cbd5e1)' }}>
            <div>{ar ? 'الحد الأقصى: 50 ألف سجل' : 'Limit: 50,000 records'}</div>
            <div>{ar ? 'التوافق: يدعم الاستيراد والتحليل المباشر في Excel وPowerBI' : 'Compatibility: Excel, PowerBI, and data tools'}</div>
          </div>
          <button
            className="primary"
            style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: '#f4b620', color: '#173044' }}
            disabled={busy || statusLoading}
            onClick={() => void downloadBackup('json')}
          >
            <Download size={16} />
            <span>{busy ? (ar ? 'جارٍ الاستخراج…' : 'Extracting…') : (ar ? 'تنزيل لقطة JSON الفورية' : 'Download JSON Snapshot')}</span>
          </button>
        </section>
      </div>
    </div>
  );
}
