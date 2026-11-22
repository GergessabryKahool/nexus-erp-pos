'use client';

import { useState, useEffect } from 'react';
import { serverApi } from '@/lib/client-api';
import {
  Truck,
  Package,
  Phone,
  Copy,
  Check,
  RefreshCw,
  AlertTriangle,
  XCircle,
  Settings,
  Send,
  Link2,
  ShieldCheck,
  Clock,
  UserCheck,
} from 'lucide-react';

const TURBO_STATUSES: Record<string, { label: string; color: string; bg: string }> = {
  '1': { label: 'جديد / قيد الانتظار', color: '#0369a1', bg: 'rgba(37, 99, 235, 0.15)' },
  '2': { label: 'مقبول بشركة الشحن', color: '#5b21b6', bg: 'rgba(79, 70, 229, 0.15)' },
  '3': { label: 'قيد التوصيل مع الكابتن', color: '#92400e', bg: 'rgba(217, 119, 6, 0.15)' },
  '4': { label: 'تم التسليم والتحصيل بنجاح', color: '#047857', bg: 'rgba(5, 150, 105, 0.15)' },
  '5': { label: 'مرتجع / رفض الاستلام', color: '#b91c1c', bg: 'rgba(220, 38, 38, 0.15)' },
  '6': { label: 'مؤجل من العميل', color: '#854d0e', bg: 'rgba(202, 138, 4, 0.15)' },
  '7': { label: 'ملغي في شركة الشحن', color: '#475569', bg: 'rgba(100, 116, 139, 0.15)' },
};

const COMMON_GOVERNORATES = [
  'القاهرة',
  'الجيزة',
  'الإسكندرية',
  'القليوبية',
  'الشرقية',
  'الدقهلية',
  'البحيرة',
  'الغربية',
  'المنوفية',
  'الفيوم',
  'بني سويف',
  'المنيا',
  'أسيوط',
  'سوهاج',
  'قنا',
  'الأقصر',
  'أسوان',
  'البحر الأحمر',
  'الوادي الجديد',
  'مطروح',
  'شمال سيناء',
  'جنوب سيناء',
  'بورسعيد',
  'الإسماعيلية',
  'السويس',
  'دمياط',
  'كفر الشيخ',
];

interface CarrierOrderProps {
  order: Record<string, any>;
  canEdit: boolean;
  canManageSettings: boolean;
  onSaved: () => void;
}

export default function CarrierOrder({ order, canEdit, canManageSettings, onSaved }: CarrierOrderProps) {
  const [mode, setMode] = useState<'create' | 'bind'>('create');
  const [bindCode, setBindCode] = useState(order.carrier?.carrier_code || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedWebhook, setCopiedWebhook] = useState(false);
  const [showSettings, setShowSettings] = useState(false);

  // Settings state
  const [settingsData, setSettingsData] = useState<{
    configured: boolean;
    clientCode: string;
    apiKey: string;
    hasApiKey: boolean;
    webhookUrl: string;
  } | null>(null);
  const [settingsApiKey, setSettingsApiKey] = useState('');
  const [settingsClientCode, setSettingsClientCode] = useState('74043');
  const [settingsBusy, setSettingsBusy] = useState(false);
  const [settingsMsg, setSettingsMsg] = useState('');

  // Dispatch form options
  const [government, setGovernment] = useState(order.delivery_details?.government || '');
  const [area, setArea] = useState(order.delivery_details?.area || '');
  const [address, setAddress] = useState(order.address || '');
  const [phone2, setPhone2] = useState(order.delivery_details?.phone2 || '');
  const [weight, setWeight] = useState(1);
  const [isFragile, setIsFragile] = useState(false);
  const [deliveryType, setDeliveryType] = useState<0 | 1>(0);
  const [dispatchNotes, setDispatchNotes] = useState(order.notes || '');

  // Load settings on mount or toggle
  useEffect(() => {
    if (!canEdit && !canManageSettings) return;
    let active = true;
    serverApi<{
      configured: boolean;
      clientCode: string;
      apiKey: string;
      hasApiKey: boolean;
      webhookUrl: string;
    }>('/api/shipping/turbo/settings')
      .then(res => {
        if (!active) return;
        setSettingsData(res);
        setSettingsClientCode(res.clientCode || '74043');
      })
      .catch(() => {
        // Fallback for non-admin viewers
      });
    return () => {
      active = false;
    };
  }, [canEdit, canManageSettings]);

  async function handleSaveSettings() {
    setSettingsBusy(true);
    setSettingsMsg('');
    try {
      const res = await serverApi<{ ok: boolean; message: string }>('/api/shipping/turbo/settings', {
        method: 'POST',
        body: JSON.stringify({ apiKey: settingsApiKey, clientCode: settingsClientCode }),
      });
      setSettingsMsg(res.message || 'تم حفظ الإعدادات بنجاح');
      const updated = await serverApi<typeof settingsData>('/api/shipping/turbo/settings');
      setSettingsData(updated);
      setSettingsApiKey('');
    } catch (err) {
      setSettingsMsg((err as Error).message);
    } finally {
      setSettingsBusy(false);
    }
  }

  async function handleCreateShipment() {
    if (!government.trim()) {
      setError('يرجى تحديد المحافظة قبل إرسال الشحنة.');
      return;
    }
    if (!area.trim()) {
      setError('يرجى كتابة المنطقة أو الحي.');
      return;
    }
    if (!address.trim()) {
      setError('يرجى كتابة عنوان التوصيل بالتفصيل.');
      return;
    }

    setBusy(true);
    setError('');
    setSuccessMsg('');
    try {
      const res = await serverApi<{ ok: boolean; carrierCode: string }>('/api/shipping/turbo', {
        method: 'POST',
        body: JSON.stringify({
          action: 'create',
          orderId: order.id,
          government: government.trim(),
          area: area.trim(),
          address: address.trim(),
          phone2: phone2.trim(),
          weight: Math.max(0.5, Number(weight) || 1),
          isFragile,
          deliveryType,
          notes: dispatchNotes.trim(),
        }),
      });
      setSuccessMsg(`تم إرسال الشحنة لـ Turbo بنجاح! رقم البوليصة: #${res.carrierCode}`);
      onSaved();
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleBindShipment() {
    if (!bindCode.trim() || !/^\d+$/.test(bindCode.trim())) {
      setError('أدخل رقم بوليصة شحن Turbo صحيحاً (أرقام فقط).');
      return;
    }

    setBusy(true);
    setError('');
    try {
      await serverApi('/api/shipping/turbo', {
        method: 'POST',
        body: JSON.stringify({
          action: 'bind',
          orderId: order.id,
          carrierCode: bindCode.trim(),
        }),
      });
      setSuccessMsg('تم ربط الشحنة بنجاح!');
      onSaved();
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleSyncStatus() {
    setBusy(true);
    setError('');
    try {
      const result = await serverApi<{ ok?: boolean; pending?: boolean }>('/api/shipping/turbo', {
        method: 'POST',
        body: JSON.stringify({ action: 'sync', orderId: order.id }),
      });
      setSuccessMsg(result.pending ? 'تحديث الشحنة قيد الانتظار. انتظر قليلًا قبل إعادة المحاولة.' : 'تم تحديث حالة الشحنة مباشرة من Turbo!');
      if (!result.pending) onSaved();
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleCancelShipment() {
    if (!window.confirm('هل أنت متأكد من رغبتك في إلغاء هذه الشحنة لدى شركة Turbo؟')) return;

    setBusy(true);
    setError('');
    try {
      await serverApi('/api/shipping/turbo', {
        method: 'POST',
        body: JSON.stringify({ action: 'cancel', orderId: order.id }),
      });
      setSuccessMsg('تم إرسال طلب إلغاء الشحنة إلى Turbo بنجاح.');
      onSaved();
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function copyText(text: string, isWebhook = false) {
    try {
      if (!navigator.clipboard) throw new Error('Clipboard unavailable');
      await navigator.clipboard.writeText(text);
      if (isWebhook) {
        setCopiedWebhook(true);
        setTimeout(() => setCopiedWebhook(false), 2500);
      } else {
        setCopiedCode(true);
        setTimeout(() => setCopiedCode(false), 2500);
      }
    } catch {
      setError('تعذر النسخ التلقائي؛ يرجى تحديد النص ونسخه يدوياً.');
    }
  }

  const carrier = order.carrier;
  const statusConfig = carrier?.status_code ? TURBO_STATUSES[carrier.status_code] : undefined;

  return (
    <div
      style={{
        margin: '16px 0',
        padding: '16px',
        border: '1px solid var(--line, #e2e8f0)',
        borderRadius: '12px',
        background: 'var(--card, #ffffff)',
        boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
      }}
    >
      {/* Header */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '8px',
          borderBottom: '1px solid var(--line, #e2e8f0)',
          paddingBottom: '12px',
          marginBottom: '14px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <div
            style={{
              width: '36px',
              height: '36px',
              borderRadius: '8px',
              background: '#e0f2fe',
              color: '#0284c7',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Truck size={20} />
          </div>
          <div>
            <h3 style={{ margin: 0, fontSize: '15px', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '6px' }}>
              إدارة شحن Turbo Express
              {settingsData?.configured && (
                <span style={{ fontSize: '11px', color: 'var(--state-success-text, #166534)', background: 'rgba(5, 150, 105, 0.15)', padding: '2px 6px', borderRadius: '4px' }}>
                  متصل 🟢
                </span>
              )}
            </h3>
            <p style={{ margin: 0, fontSize: '12px', color: 'var(--text-muted, #64748b)' }}>
              الربط المباشر لإنشاء البوالص ومتابعة حالة الكابتن والتسليم تلقائياً
            </p>
          </div>
        </div>

        {(canEdit || canManageSettings) && <button
          type="button"
          onClick={() => setShowSettings(!showSettings)}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '5px',
            fontSize: '12px',
            padding: '6px 10px',
            borderRadius: '6px',
            border: '1px solid var(--line, #cbd5e1)',
            background: showSettings ? 'var(--surface-soft, #f1f5f9)' : 'transparent',
            cursor: 'pointer',
          }}
        >
          <Settings size={14} />
          {showSettings ? 'إخفاء إعدادات الربط' : 'إعدادات Turbo والـ Webhook'}
        </button>}
      </div>

      {/* Settings Panel */}
      {showSettings && (
        <div
          style={{
            background: 'var(--surface-soft, #f8fafc)',
            border: '1px solid #e2e8f0',
            borderRadius: '10px',
            padding: '14px',
            marginBottom: '16px',
          }}
        >
          <h4 style={{ margin: '0 0 10px', fontSize: '13px', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '6px' }}>
            <ShieldCheck size={16} color="#0284c7" />
            بيانات الربط مع نظام Turbo (لوحة التحكم الخاصة بك)
          </h4>

          {/* Webhook Copy Box */}
          <div style={{ marginBottom: '12px' }}>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-soft, #334155)', marginBottom: '4px' }}>
              رابط الـ Webhook الخاص بك (انسخه وضعه في لوحة تحكم Turbo):
            </label>
            <div style={{ display: 'flex', gap: '6px' }}>
              <input
                type="text"
                readOnly
                value={settingsData?.webhookUrl || 'جارٍ التحميل...'}
                style={{
                  flex: 1,
                  padding: '7px 10px',
                  fontSize: '12px',
                  background: 'var(--control-bg, #ffffff)',
                  border: '1px solid var(--line, #cbd5e1)',
                  borderRadius: '6px',
                  direction: 'ltr',
                  color: 'var(--text, #0f172a)',
                }}
              />
              <button
                type="button"
                onClick={() => settingsData?.webhookUrl && copyText(settingsData.webhookUrl, true)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  padding: '7px 12px',
                  fontSize: '12px',
                  borderRadius: '6px',
                  border: 'none',
                  background: copiedWebhook ? '#047857' : '#0369a1',
                  color: '#ffffff',
                  cursor: 'pointer',
                  fontWeight: 600,
                }}
              >
                {copiedWebhook ? <Check size={14} /> : <Copy size={14} />}
                {copiedWebhook ? 'تم النسخ!' : 'نسخ الرابط'}
              </button>
            </div>
            <small style={{ display: 'block', marginTop: '4px', color: 'var(--text-muted, #64748b)', fontSize: '11px' }}>
              💡 ضع هذا الرابط في خانة <b>رابط الـ Webhook الخاص بك</b> في شاشة ربط الشحنات في Turbo لتستقبل تحديثات الكابتن والتسليم فوراً.
            </small>
          </div>

          {/* API Key & Client Code Config Form */}
          {canManageSettings && <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
              gap: '10px',
              marginTop: '12px',
              paddingTop: '10px',
              borderTop: '1px dashed var(--line, #cbd5e1)',
            }}
          >
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-soft, #334155)', marginBottom: '4px' }}>
                كود العميل (Client Code):
              </label>
              <input
                type="text"
                value={settingsClientCode}
                onChange={e => setSettingsClientCode(e.target.value)}
                placeholder="74043"
                style={{
                  width: '100%',
                  padding: '7px 10px',
                  fontSize: '12px',
                  border: '1px solid var(--line, #cbd5e1)',
                  borderRadius: '6px',
                  background: 'var(--control-bg, #ffffff)',
                }}
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-soft, #334155)', marginBottom: '4px' }}>
                مفتاح الربط (Authentication Key):
              </label>
              <input
                type="password"
                value={settingsApiKey}
                onChange={e => setSettingsApiKey(e.target.value)}
                placeholder={settingsData?.hasApiKey ? '•••••••••••• (محفوظ مسبقاً)' : 'ألصق مفتاح الربط هنا'}
                style={{
                  width: '100%',
                  padding: '7px 10px',
                  fontSize: '12px',
                  border: '1px solid var(--line, #cbd5e1)',
                  borderRadius: '6px',
                  background: 'var(--control-bg, #ffffff)',
                }}
              />
            </div>
          </div>}

          {canManageSettings && <div style={{ marginTop: '10px', display: 'flex', alignItems: 'center', gap: '10px' }}>
            <button
              type="button"
              disabled={settingsBusy || (!settingsApiKey && !settingsData?.hasApiKey)}
              onClick={handleSaveSettings}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                padding: '6px 14px',
                fontSize: '12px',
                fontWeight: 600,
                borderRadius: '6px',
                border: 'none',
                background: '#0f172a',
                color: '#ffffff',
                cursor: settingsBusy ? 'not-allowed' : 'pointer',
              }}
            >
              {settingsBusy ? <RefreshCw size={14} className="spin" /> : <ShieldCheck size={14} />}
              حفظ واختبار الربط الآن
            </button>
            {settingsMsg && (
              <span style={{ fontSize: '12px', color: settingsMsg.includes('نجاح') ? 'var(--state-success-text, #166534)' : 'var(--state-error-text, #b91c1c)' }}>
                {settingsMsg}
              </span>
            )}
          </div>}
        </div>
      )}

      {/* Case 1: Shipment Already Linked */}
      {carrier ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {/* Status Box */}
          <div
            style={{
              padding: '12px 14px',
              borderRadius: '8px',
              background: statusConfig?.bg || 'var(--surface-soft, #f8fafc)',
              border: `1px solid ${statusConfig?.color || '#cbd5e1'}30`,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '10px',
            }}
          >
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                <span
                  style={{
                    display: 'inline-block',
                    padding: '3px 8px',
                    borderRadius: '6px',
                    fontSize: '12px',
                    fontWeight: 700,
                    background: statusConfig?.color || '#0369a1',
                    color: '#ffffff',
                  }}
                >
                  {carrier.status_text || statusConfig?.label || 'قيد المتابعة'}
                </span>
                <span style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text, #0f172a)' }}>
                  بوليصة شحن Turbo: #{carrier.carrier_code}
                </span>
                <button
                  type="button"
                  onClick={() => copyText(carrier.carrier_code)}
                  title="نسخ رقم البوليصة"
                  style={{
                    border: 'none',
                    background: 'transparent',
                    cursor: 'pointer',
                    color: 'var(--text-muted, #64748b)',
                    display: 'inline-flex',
                    alignItems: 'center',
                  }}
                >
                  {copiedCode ? <Check size={14} color="#059669" /> : <Copy size={14} />}
                </button>
              </div>

              {carrier.synced_at && (
                <div style={{ fontSize: '11px', color: 'var(--text-muted, #64748b)', display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <Clock size={12} />
                  آخر تحديث للحالة: {new Date(carrier.synced_at).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })}
                </div>
              )}
            </div>

            {canEdit && (
              <div style={{ display: 'flex', gap: '6px' }}>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleSyncStatus}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                    padding: '6px 12px',
                    fontSize: '12px',
                    borderRadius: '6px',
                    border: '1px solid var(--line, #cbd5e1)',
                    background: 'var(--control-bg, #ffffff)',
                    cursor: busy ? 'not-allowed' : 'pointer',
                    fontWeight: 600,
                  }}
                >
                  <RefreshCw size={14} className={busy ? 'spin' : ''} />
                  تحديث الحالة الآن
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleCancelShipment}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                    padding: '6px 10px',
                    fontSize: '12px',
                    borderRadius: '6px',
                    border: '1px solid var(--state-error-text, #fecaca)',
                    background: 'var(--state-error-bg, #fff1f2)',
                    color: 'var(--state-error-text, #be123c)',
                    cursor: busy ? 'not-allowed' : 'pointer',
                    fontWeight: 600,
                  }}
                >
                  <XCircle size={14} />
                  إلغاء الشحنة
                </button>
              </div>
            )}
          </div>

          {/* Captain Info (If Assigned) */}
          {(carrier.details?.captain || carrier.details?.captain_number1) && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '12px',
                padding: '10px 14px',
                background: 'rgba(34, 197, 94, 0.12)',
                border: '1px solid rgba(34, 197, 94, 0.3)',
                borderRadius: '8px',
              }}
            >
              <div
                style={{
                  width: '32px',
                  height: '32px',
                  borderRadius: '50%',
                  background: '#047857',
                  color: '#ffffff',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <UserCheck size={18} />
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--state-success-text, #166534)' }}>
                  كابتن التوصيل: {carrier.details.captain || 'المندوب المعين'}
                </div>
                <div style={{ display: 'flex', gap: '12px', marginTop: '2px', flexWrap: 'wrap' }}>
                  {carrier.details.captain_number1 && (
                    <a
                      href={`tel:${carrier.details.captain_number1}`}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px',
                        fontSize: '12px',
                        color: 'var(--state-success-text, #166534)',
                        textDecoration: 'none',
                        fontWeight: 600,
                      }}
                    >
                      <Phone size={12} />
                      {carrier.details.captain_number1}
                    </a>
                  )}
                  {carrier.details.captain_number2 && (
                    <a
                      href={`tel:${carrier.details.captain_number2}`}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px',
                        fontSize: '12px',
                        color: 'var(--state-success-text, #166534)',
                        textDecoration: 'none',
                        fontWeight: 600,
                      }}
                    >
                      <Phone size={12} />
                      هاتف بديل: {carrier.details.captain_number2}
                    </a>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Delay Alert */}
          {carrier.details?.delay_reason && (
            <div
              style={{
                padding: '10px 12px',
                borderRadius: '8px',
                background: 'rgba(245, 158, 11, 0.12)',
                border: '1px solid rgba(245, 158, 11, 0.3)',
                color: 'var(--state-warn-text, #92400e)',
                fontSize: '12px',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
              }}
            >
              <AlertTriangle size={16} />
              <span>
                <b>سبب تأجيل الشحنة:</b> {carrier.details.delay_reason}
              </span>
            </div>
          )}

          {/* Return Alert */}
          {carrier.details?.return_reason && (
            <div
              style={{
                padding: '10px 12px',
                borderRadius: '8px',
                background: 'rgba(239, 68, 68, 0.12)',
                border: '1px solid rgba(239, 68, 68, 0.3)',
                color: 'var(--state-error-text, #b91c1c)',
                fontSize: '12px',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
              }}
            >
              <XCircle size={16} />
              <span>
                <b>سبب رفض / إرجاع الشحنة:</b> {carrier.details.return_reason}
              </span>
            </div>
          )}

          {carrier.last_error && (
            <div style={{ color: 'var(--state-error-text, #b91c1c)', fontSize: '12px', marginTop: '4px' }}>
              ⚠️ {carrier.last_error}
            </div>
          )}
        </div>
      ) : (
        /* Case 2: No Shipment Linked Yet -> Create or Bind */
        <div>
          {/* Mode Selector Tabs */}
          <div
            style={{
              display: 'flex',
              gap: '6px',
              borderBottom: '1px solid #e2e8f0',
              paddingBottom: '8px',
              marginBottom: '12px',
            }}
          >
            <button
              type="button"
              onClick={() => setMode('create')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '7px 14px',
                borderRadius: '8px',
                border: 'none',
                background: mode === 'create' ? '#0369a1' : 'var(--surface-soft, #f1f5f9)',
                color: mode === 'create' ? '#ffffff' : 'var(--text-muted, #475569)',
                fontWeight: 600,
                fontSize: '12px',
                cursor: 'pointer',
              }}
            >
              <Send size={14} />
              إرسال الشحنة لـ Turbo واستخراج بوليصة فوراً
            </button>
            <button
              type="button"
              onClick={() => setMode('bind')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '7px 14px',
                borderRadius: '8px',
                border: 'none',
                background: mode === 'bind' ? '#0369a1' : 'var(--surface-soft, #f1f5f9)',
                color: mode === 'bind' ? '#ffffff' : 'var(--text-muted, #475569)',
                fontWeight: 600,
                fontSize: '12px',
                cursor: 'pointer',
              }}
            >
              <Link2 size={14} />
              ربط برقم بوليصة موجود مسبقاً
            </button>
          </div>

          {mode === 'create' ? (
            /* Creation Form */
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {/* Order quick summary */}
              <div
                style={{
                  padding: '10px 12px',
                  background: 'var(--surface-soft, #f8fafc)',
                  border: '1px solid #e2e8f0',
                  borderRadius: '8px',
                  fontSize: '12px',
                  display: 'flex',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: '8px',
                }}
              >
                <div>
                  <b>العميل:</b> {order.customer_name || 'بدون اسم'} ({order.customer_phone || 'بدون هاتف'})
                </div>
                <div>
                  <b>المبلغ المطلوب تحصيله عند الاستلام:</b>{' '}
                  <span style={{ color: 'var(--state-success-text, #166534)', fontWeight: 700 }}>
                    {order.total || 0} ج.م
                  </span>
                </div>
              </div>

              {/* Delivery Details Override / Check */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
                  gap: '10px',
                }}
              >
                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>
                    المحافظة <span style={{ color: 'var(--state-error-text, #b91c1c)' }}>*</span>:
                  </label>
                  <input
                    type="text"
                    list="turbo-gov-list"
                    value={government}
                    onChange={e => setGovernment(e.target.value)}
                    placeholder="اختر أو اكتب المحافظة..."
                    style={{
                      width: '100%',
                      padding: '7px 10px',
                      fontSize: '12px',
                      border: '1px solid var(--line, #cbd5e1)',
                      borderRadius: '6px',
                    }}
                  />
                  <datalist id="turbo-gov-list">
                    {COMMON_GOVERNORATES.map(gov => (
                      <option key={gov} value={gov} />
                    ))}
                  </datalist>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>
                    المنطقة / الحي <span style={{ color: 'var(--state-error-text, #b91c1c)' }}>*</span>:
                  </label>
                  <input
                    type="text"
                    value={area}
                    onChange={e => setArea(e.target.value)}
                    placeholder="مثال: مدينة نصر، المعادي، الدقي..."
                    style={{
                      width: '100%',
                      padding: '7px 10px',
                      fontSize: '12px',
                      border: '1px solid var(--line, #cbd5e1)',
                      borderRadius: '6px',
                    }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>
                    هاتف بديل للمستلم (اختياري):
                  </label>
                  <input
                    type="text"
                    value={phone2}
                    onChange={e => setPhone2(e.target.value)}
                    placeholder="01xxxxxxxxx"
                    style={{
                      width: '100%',
                      padding: '7px 10px',
                      fontSize: '12px',
                      border: '1px solid var(--line, #cbd5e1)',
                      borderRadius: '6px',
                    }}
                  />
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>
                  العنوان بالتفصيل <span style={{ color: 'var(--state-error-text, #b91c1c)' }}>*</span>:
                </label>
                <input
                  type="text"
                  value={address}
                  onChange={e => setAddress(e.target.value)}
                  placeholder="رقم العمارة، اسم الشارع، رقم الشقة أو علامة مميزة..."
                  style={{
                    width: '100%',
                    padding: '7px 10px',
                    fontSize: '12px',
                    border: '1px solid var(--line, #cbd5e1)',
                    borderRadius: '6px',
                  }}
                />
              </div>

              {/* Weight, Fragile, Delivery Type */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
                  gap: '10px',
                  alignItems: 'center',
                }}
              >
                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>
                    وزن الشحنة (كجم):
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min="0.5"
                    max="100"
                    value={weight}
                    onChange={e => setWeight(Number(e.target.value))}
                    style={{
                      width: '100%',
                      padding: '7px 10px',
                      fontSize: '12px',
                      border: '1px solid var(--line, #cbd5e1)',
                      borderRadius: '6px',
                    }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>
                    نوع التوصيل:
                  </label>
                  <select
                    value={deliveryType}
                    onChange={e => setDeliveryType(Number(e.target.value) as 0 | 1)}
                    style={{
                      width: '100%',
                      padding: '7px 10px',
                      fontSize: '12px',
                      border: '1px solid var(--line, #cbd5e1)',
                      borderRadius: '6px',
                      background: 'var(--control-bg, #ffffff)',
                    }}
                  >
                    <option value={0}>توصيل عادي (Standard)</option>
                    <option value={1}>توصيل سريع (Next Day / Express)</option>
                  </select>
                </div>

                <div style={{ paddingTop: '18px' }}>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '12px', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={isFragile}
                      onChange={e => setIsFragile(e.target.checked)}
                      style={{ width: '16px', height: '16px' }}
                    />
                    <b>شحنة قابلة للكسر (Fragile) ⚠️</b>
                  </label>
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>
                  ملاحظات للشحن (تظهر للمندوب):
                </label>
                <input
                  type="text"
                  value={dispatchNotes}
                  onChange={e => setDispatchNotes(e.target.value)}
                  placeholder="مثال: يرجى الاتصال قبل الوصول بنصف ساعة..."
                  style={{
                    width: '100%',
                    padding: '7px 10px',
                    fontSize: '12px',
                    border: '1px solid var(--line, #cbd5e1)',
                    borderRadius: '6px',
                  }}
                />
              </div>

              {/* Submit Dispatch */}
              {canEdit && (
                <div style={{ marginTop: '6px' }}>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleCreateShipment}
                    style={{
                      width: '100%',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '8px',
                      padding: '10px 16px',
                      fontSize: '13px',
                      fontWeight: 700,
                      borderRadius: '8px',
                      border: 'none',
                      background: 'linear-gradient(135deg, #0369a1 0%, #075985 100%)',
                      color: '#ffffff',
                      cursor: busy ? 'not-allowed' : 'pointer',
                      boxShadow: '0 2px 4px rgba(2, 132, 199, 0.25)',
                    }}
                  >
                    {busy ? <RefreshCw size={16} className="spin" /> : <Send size={16} />}
                    {busy ? 'جارٍ إرسال الشحنة لشركة Turbo...' : '🚀 إرسال الشحنة لشركة Turbo واستخراج البوليصة الآن'}
                  </button>
                </div>
              )}
            </div>
          ) : (
            /* Bind Form */
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <p style={{ margin: 0, fontSize: '12px', color: 'var(--text-muted, #64748b)' }}>
                إذا كنت قد أنشأت الشحنة مسبقاً من لوحة تحكم Turbo أو التطبيق، أدخل رقم البوليصة لربطها ومتابعة حالتها تلقائياً:
              </p>
              <div style={{ display: 'flex', gap: '8px' }}>
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]+"
                  maxLength={30}
                  value={bindCode}
                  placeholder="أدخل رقم بوليصة Turbo (مثال: 7389146)..."
                  disabled={busy || !canEdit}
                  onChange={e => setBindCode(e.target.value)}
                  style={{
                    flex: 1,
                    padding: '8px 12px',
                    fontSize: '13px',
                    border: '1px solid var(--line, #cbd5e1)',
                    borderRadius: '6px',
                  }}
                />
                {canEdit && <button
                  type="button"
                  disabled={busy || !bindCode.trim()}
                  onClick={handleBindShipment}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    padding: '8px 16px',
                    fontSize: '13px',
                    fontWeight: 600,
                    borderRadius: '6px',
                    border: 'none',
                    background: '#0369a1',
                    color: '#ffffff',
                    cursor: busy || !bindCode.trim() ? 'not-allowed' : 'pointer',
                  }}
                >
                  {busy ? <RefreshCw size={14} className="spin" /> : <Link2 size={14} />}
                  {busy ? 'جارٍ التحقق...' : 'ربط البوليصة'}
                </button>}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Messages */}
      {error && (
        <div
          role="alert"
          style={{
            marginTop: '10px',
            padding: '8px 12px',
            borderRadius: '6px',
            background: 'rgba(239, 68, 68, 0.12)',
            border: '1px solid rgba(239, 68, 68, 0.3)',
            color: 'var(--state-error-text, #b91c1c)',
            fontSize: '12px',
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
          }}
        >
          <AlertTriangle size={14} />
          {error}
        </div>
      )}

      {successMsg && (
        <div
          role="status"
          style={{
            marginTop: '10px',
            padding: '8px 12px',
            borderRadius: '6px',
            background: 'rgba(34, 197, 94, 0.12)',
            border: '1px solid rgba(34, 197, 94, 0.3)',
            color: 'var(--state-success-text, #166534)',
            fontSize: '12px',
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
          }}
        >
          <Check size={14} />
          {successMsg}
        </div>
      )}
    </div>
  );
}
