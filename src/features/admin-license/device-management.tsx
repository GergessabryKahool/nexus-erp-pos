'use client';

import { useState, useEffect } from 'react';
import { Check, Copy, Edit2, Laptop, RefreshCw, Trash2, XCircle, Zap } from 'lucide-react';
import type { AuthorizedDevice } from '@/lib/security/device-license-types';
import type { DeviceManagementController } from './use-device-management';

const statusLabels: Record<string, string> = {
  all: 'كل الأجهزة',
  pending: 'بانتظار الموافقة',
  active: 'نشط',
  blocked: 'محظور',
  expired: 'منتهي الصلاحية'
};

const cellStyle: React.CSSProperties = {
  padding: '0.85rem 0.75rem',
  borderBottom: '1px solid var(--line)',
  verticalAlign: 'middle',
  color: 'var(--text)'
};

export function DeviceSummary({ manager }: { manager: DeviceManagementController }) {
  const mode = manager.data?.enforcement;
  const pending = manager.data?.pendingCount;

  async function toggle() {
    if (!mode) return;
    const next = mode === 'required' ? 'off' : 'required';
    if (!window.confirm(next === 'required' ? 'تفعيل اعتماد الأجهزة؟ سيحتاج كل متصفح جديد موافقة المسؤول.' : 'إيقاف اعتماد الأجهزة مؤقتًا والسماح للمتصفحات بالدخول؟')) return;
    await manager.runAction({ action: 'toggle_enforcement', mode: next }, next === 'required' ? 'تم تفعيل اعتماد الأجهزة.' : 'تم إيقاف اعتماد الأجهزة.');
  }

  return (
    <section
      className="admin-license-box"
      style={{
        border: pending ? '1.5px solid rgba(245, 158, 11, 0.45)' : '1px solid var(--line)',
        background: pending ? 'var(--state-warn-bg, rgba(245, 158, 11, 0.08))' : 'var(--card)',
        borderRadius: 12,
        padding: '1.25rem',
        marginBottom: '1.25rem'
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
        <strong style={{ color: 'var(--text)', fontSize: '1rem' }}>رقابة الأجهزة والمتصفحات</strong>
        <span style={{ color: mode === 'required' ? '#16a34a' : '#d97706', fontWeight: 700, fontSize: '0.85rem' }}>
          {mode === 'required' ? '● اعتماد مطلوب' : mode === 'off' ? '○ مفتوحة مؤقتًا' : 'جارٍ التحميل…'}
        </span>
      </div>
      {manager.data && (
        <p style={{ margin: '0.5rem 0 1rem', color: 'var(--muted)', fontSize: '0.88rem' }}>
          {manager.data.registeredCount} جهاز مسجل ({pending} بانتظار الموافقة)
        </p>
      )}
      <button
        type="button"
        className="device-btn"
        disabled={!mode || manager.saving || manager.loading}
        onClick={() => void toggle()}
      >
        {mode === 'off' ? 'تفعيل فرض الأجهزة' : 'إيقاف فرض الأجهزة'}
      </button>
      {manager.error && <p role="alert" className="backend-inline-error" style={{ marginTop: '0.75rem' }}>{manager.error}</p>}
      {manager.notice && <p role="status" className="backend-inline-success" style={{ marginTop: '0.75rem' }}>{manager.notice}</p>}
    </section>
  );
}

function DeviceRow({ device, manager }: { device: AuthorizedDevice; manager: DeviceManagementController }) {
  const initialDuration = device.status === 'active' && !device.expiresAt ? 0 : (device.durationDays > 0 ? device.durationDays : 365);
  const [duration, setDuration] = useState(initialDuration);
  useEffect(() => {
    if (device.status === 'active' && !device.expiresAt) {
      setDuration(0);
    } else if (device.durationDays > 0) {
      setDuration(device.durationDays);
    }
  }, [device.durationDays, device.expiresAt, device.status]);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(device.deviceName);
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState('');
  const disabled = manager.saving || manager.loading;

  async function copy() {
    setCopyError('');
    try {
      await navigator.clipboard.writeText(device.deviceFingerprint);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopyError('تعذر نسخ البصمة. يمكنك تحديدها ونسخها.');
    }
  }

  async function rename() {
    if (await manager.runAction({ action: 'rename', deviceId: device.id, name: name.trim() }, 'تم حفظ اسم الجهاز.')) {
      setEditing(false);
    }
  }

  function block() {
    if (window.confirm('حظر هذا الجهاز ومنعه فورًا من الوصول للنظام؟')) {
      void manager.runAction({ action: 'block', deviceId: device.id }, 'تم حظر الجهاز.');
    }
  }

  function remove() {
    if (window.confirm('حذف الجهاز من السجل؟ إذا اتصل مجددًا سيظهر كجهاز جديد.')) {
      void manager.runAction({ action: 'delete', deviceId: device.id }, 'تم حذف الجهاز من السجل.');
    }
  }

  const isPending = device.status === 'pending';

  return (
    <tr
      className={isPending ? 'device-row-pending' : undefined}
      style={{
        transition: 'background-color 0.2s ease'
      }}
    >
      <td style={cellStyle}>
        {editing ? (
          <form onSubmit={event => { event.preventDefault(); void rename(); }} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <input
              aria-label="اسم الجهاز الجديد"
              maxLength={100}
              value={name}
              onChange={event => setName(event.target.value)}
              required
              disabled={disabled}
              className="device-select"
            />
            <button type="submit" className="device-btn" disabled={disabled || !name.trim()} aria-label="حفظ اسم الجهاز">
              <Check size={14} />
            </button>
            <button type="button" className="device-btn" disabled={disabled} onClick={() => setEditing(false)}>
              إلغاء
            </button>
          </form>
        ) : (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <strong style={{ color: 'var(--text)', fontSize: '0.92rem' }}>{device.deviceName}</strong>
            <button
              type="button"
              aria-label={`تعديل اسم ${device.deviceName}`}
              className="device-btn"
              disabled={disabled}
              onClick={() => { setName(device.deviceName); setEditing(true); }}
            >
              <Edit2 size={12} />
            </button>
          </div>
        )}
        {(device.lastUserDisplayName || device.lastUserUsername) && (
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5, background: 'rgba(56, 189, 248, 0.12)', color: '#0284c7', padding: '3px 8px', borderRadius: 6, fontSize: '0.78rem', marginTop: 5, fontWeight: 700 }}>
            <span>👤 المستخدم: {device.lastUserDisplayName || device.lastUserUsername}</span>
            {device.lastUserRole && <span style={{ opacity: 0.85 }}>({device.lastUserRole})</span>}
          </div>
        )}
        <small style={{ color: 'var(--muted)', display: 'block', marginTop: 4, fontSize: '0.8rem' }}>
          {device.browser || 'متصفح غير محدد'} • {device.os || 'نظام غير محدد'}
        </small>
      </td>

      <td style={cellStyle}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <code dir="ltr" className="device-code">
            {device.deviceFingerprint}
          </code>
          <button
            type="button"
            className="device-btn"
            onClick={() => void copy()}
            aria-label="نسخ بصمة الجهاز"
            title="نسخ البصمة"
          >
            {copied ? <Check size={14} color="#16a34a" /> : <Copy size={14} />}
          </button>
        </div>
        {copyError && <small role="alert" style={{ color: '#dc2626', display: 'block', marginTop: 4 }}>{copyError}</small>}
      </td>

      <td style={cellStyle}>
        <div style={{ color: 'var(--text)', fontWeight: 600 }}>{device.ipAddress || 'غير متاح'}</div>
        <small style={{ color: 'var(--muted)', display: 'block', marginTop: 4, fontSize: '0.8rem' }}>
          آخر ظهور: {new Date(device.lastSeenAt).toLocaleString('ar-EG')}
        </small>
      </td>

      <td style={cellStyle}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div>
            {device.status === 'active' && !device.expiresAt ? (
              <span className="device-status-badge" style={{ background: 'rgba(59, 130, 246, 0.15)', color: '#2563eb', border: '1px solid rgba(59, 130, 246, 0.3)', fontWeight: 700 }}>
                ● اعتماد دائم (مدى الحياة)
              </span>
            ) : device.status === 'active' ? (
              <span className="device-status-badge device-status-active">
                ● نشط وساري
              </span>
            ) : (
              <span className={`device-status-badge device-status-${device.status}`}>
                ● {statusLabels[device.status] || device.status}
              </span>
            )}
          </div>
          {device.expiresAt ? (() => {
            const msLeft = new Date(device.expiresAt).getTime() - Date.now();
            const daysLeft = Math.ceil(msLeft / 86_400_000);
            const isExpired = daysLeft <= 0;
            return (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 3, marginTop: 4, fontSize: '0.82rem' }}>
                <span style={{ color: 'var(--text)', fontWeight: 700 }}>
                  ينتهي في: {new Date(device.expiresAt).toLocaleDateString('ar-EG', { year: 'numeric', month: 'short', day: 'numeric' })}
                </span>
                {isExpired ? (
                  <span style={{ color: '#dc2626', fontWeight: 700 }}>❌ انتهت الصلاحية</span>
                ) : (
                  <span style={{ color: daysLeft <= 14 ? '#d97706' : '#16a34a', fontWeight: 700 }}>
                    ⏳ متبقي {daysLeft} {daysLeft === 1 ? 'يوم' : daysLeft === 2 ? 'يومان' : daysLeft <= 10 ? 'أيام' : 'يومًا'}
                  </span>
                )}
                {device.durationDays > 0 && (
                  <small style={{ color: 'var(--muted)', fontSize: '0.75rem' }}>
                    المدة المعتمدة: ({device.durationDays === 365 ? 'سنة كاملة' : device.durationDays === 30 ? 'شهر' : device.durationDays === 90 ? '3 شهور' : device.durationDays === 7 ? 'أسبوع' : `${device.durationDays} يوم`})
                  </small>
                )}
              </div>
            );
          })() : device.status === 'active' && (
            <div style={{ marginTop: 2 }}>
              <small style={{ color: '#2563eb', fontSize: '0.8rem', fontWeight: 700 }}>ترخيص مفتوح غير مقيد بمدة</small>
            </div>
          )}
        </div>
      </td>

      <td style={cellStyle}>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          <select
            aria-label={`مدة اعتماد ${device.deviceName}`}
            value={duration}
            onChange={event => setDuration(Number(event.target.value))}
            disabled={disabled}
            className="device-select"
          >
            <option value={1}>يوم (1 day)</option>
            <option value={7}>أسبوع (7 days)</option>
            <option value={30}>شهر (30 يوم)</option>
            <option value={90}>3 شهور (90 يوم)</option>
            <option value={365}>سنة (365 يوم)</option>
            <option value={0}>دائم (مدى الحياة)</option>
          </select>
          <button
            type="button"
            className="device-btn device-btn-primary"
            disabled={disabled}
            onClick={() => void manager.runAction({ action: 'approve', deviceId: device.id, durationDays: duration }, duration === 0 ? 'تم اعتماد الجهاز كجهاز دائم مدى الحياة.' : duration === 365 ? 'تم تمديد اعتماد الجهاز لسنة كاملة (365 يوم) بنجاح.' : `تم اعتماد الجهاز لمدة ${duration} يوم بنجاح.`)}
          >
            <Zap size={13} /> {device.status === 'active' ? 'تجديد الصلاحية' : 'تفعيل واعتماد'}
          </button>
          {device.status !== 'blocked' && (
            <button
              type="button"
              className="device-btn device-btn-danger"
              disabled={disabled}
              onClick={block}
            >
              <XCircle size={13} /> حظر
            </button>
          )}
          <button
            type="button"
            className="device-btn device-btn-danger"
            disabled={disabled}
            onClick={remove}
            aria-label={`حذف ${device.deviceName}`}
            title="حذف الجهاز"
          >
            <Trash2 size={13} />
          </button>
        </div>
      </td>
    </tr>
  );
}

export default function DeviceManagement({ manager }: { manager: DeviceManagementController }) {
  const pagination = manager.data?.pagination;
  const disabled = manager.loading || manager.saving;
  const devices = manager.data?.devices ?? [];

  return (
    <section
      aria-label="إدارة الأجهزة"
      aria-busy={disabled}
      className="admin-license-box"
      style={{
        borderRadius: 12,
        padding: '1.25rem',
        border: '1px solid var(--line)',
        background: 'var(--card)'
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', alignItems: 'center', marginBottom: 16 }}>
        <div>
          <h3 style={{ display: 'flex', gap: 8, alignItems: 'center', margin: 0, color: 'var(--text)', fontSize: '1.15rem' }}>
            <Laptop size={20} color="#2563eb" /> الأجهزة والمتصفحات
          </h3>
          <p style={{ margin: '4px 0 0', color: 'var(--muted)', fontSize: '0.88rem' }}>
            اعتماد الأجهزة المسجلة وتحديد صلاحيتها أو حظرها.
          </p>
        </div>
        <button type="button" className="device-btn" disabled={disabled} onClick={() => void manager.reload()}>
          <RefreshCw size={14} className={disabled ? 'spin' : ''} /> تحديث القائمة
        </button>
      </div>

      <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'center', marginBottom: 16 }}>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--text)', fontSize: '0.9rem', fontWeight: 600 }}>
          الحالة
          <select
            value={manager.query.status}
            disabled={manager.saving}
            onChange={event => manager.changeStatus(event.target.value)}
            className="device-select"
          >
            {Object.entries(statusLabels).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </label>

        <label style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--text)', fontSize: '0.9rem', fontWeight: 600 }}>
          عدد الأجهزة في الصفحة
          <select
            value={manager.query.limit}
            disabled={manager.saving}
            onChange={event => manager.changeLimit(Number(event.target.value))}
            className="device-select"
          >
            <option value={25}>25</option>
            <option value={50}>50</option>
            <option value={100}>100</option>
          </select>
        </label>

        {pagination && (
          <span style={{ color: 'var(--muted)', fontSize: '0.85rem' }}>
            {pagination.totalCount} جهاز مطابق • {manager.data?.pendingCount} جهاز بانتظار الموافقة إجمالًا
          </span>
        )}
      </div>

      {manager.loading ? (
        <p role="status" style={{ color: 'var(--muted)', padding: '1rem' }}>جارٍ تحميل الأجهزة…</p>
      ) : manager.error ? (
        <p role="alert" className="backend-inline-error">{manager.error}</p>
      ) : devices.length === 0 ? (
        <p style={{ color: 'var(--muted)', padding: '1rem', textAlign: 'center' }}>لا توجد أجهزة مطابقة للحالة المحددة.</p>
      ) : (
        <div style={{ overflowX: 'auto', borderRadius: 8, border: '1px solid var(--line)' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'right', fontSize: '0.88rem' }}>
            <thead>
              <tr style={{ background: 'var(--surface-soft)' }}>
                <th style={{ ...cellStyle, color: 'var(--text)', fontWeight: 700 }}>الجهاز والمتصفح</th>
                <th style={{ ...cellStyle, color: 'var(--text)', fontWeight: 700 }}>البصمة</th>
                <th style={{ ...cellStyle, color: 'var(--text)', fontWeight: 700 }}>العنوان وآخر ظهور</th>
                <th style={{ ...cellStyle, color: 'var(--text)', fontWeight: 700 }}>الحالة والصلاحية</th>
                <th style={{ ...cellStyle, color: 'var(--text)', fontWeight: 700 }}>الإجراءات</th>
              </tr>
            </thead>
            <tbody>
              {devices.map(device => (
                <DeviceRow key={device.id} device={device} manager={manager} />
              ))}
            </tbody>
          </table>
        </div>
      )}

      {pagination && (
        <nav
          aria-label="صفحات الأجهزة"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            marginTop: 16
          }}
        >
          <button
            type="button"
            className="device-btn"
            disabled={disabled || !pagination.hasPreviousPage}
            onClick={() => manager.changePage(manager.query.page - 1)}
          >
            السابق
          </button>
          <span style={{ color: 'var(--muted)', fontSize: '0.85rem' }}>
            صفحة {pagination.page} من {pagination.totalPages}
          </span>
          <button
            type="button"
            className="device-btn"
            disabled={disabled || !pagination.hasNextPage || manager.query.page >= 10_000}
            onClick={() => manager.changePage(manager.query.page + 1)}
          >
            التالي
          </button>
        </nav>
      )}
    </section>
  );
}
