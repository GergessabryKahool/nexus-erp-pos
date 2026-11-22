'use client';

import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import {
  Building2, CheckCircle2, CircleDollarSign, LockKeyhole, ReceiptText,
  Save, Settings2, ShieldCheck, ShoppingBag, SlidersHorizontal,
} from 'lucide-react';
import { serverApi } from '@/lib/client-api';

type GroupName = 'identity' | 'tax' | 'sales' | 'receipts' | 'operations' | 'inventory';
type AppSettings = Record<string, string | number | boolean>;
type Capabilities = Record<GroupName, boolean>;
type SettingsResponse = { settings: AppSettings; capabilities: Capabilities };
type FieldDefinition = { key: string; kind: 'text' | 'email' | 'tel' | 'number' | 'checkbox' | 'textarea' | 'mode'; ar: string; en: string; min?: number; max?: number; step?: number };

const groupDefinitions: { id: GroupName; permission: string; title: [string, string]; description: [string, string]; icon: typeof Building2; fields: FieldDefinition[] }[] = [
  {
    id: 'identity', permission: 'settings.identity', title: ['بيانات المنشأة', 'Business identity'],
    description: ['بيانات النشاط التي تظهر في النظام والفواتير.', 'Business details used across the site and receipts.'], icon: Building2,
    fields: [
      { key: 'company', kind: 'text', ar: 'اسم المنشأة الظاهر', en: 'Display name' },
      { key: 'legalName', kind: 'text', ar: 'الاسم القانوني', en: 'Legal name' },
      { key: 'phone', kind: 'tel', ar: 'هاتف المنشأة', en: 'Business phone' },
      { key: 'email', kind: 'email', ar: 'البريد الإلكتروني', en: 'Email address' },
      { key: 'address', kind: 'text', ar: 'العنوان', en: 'Address' },
    ],
  },
  {
    id: 'tax', permission: 'settings.tax', title: ['الضريبة والعملة', 'Tax & currency'],
    description: ['اضبط الضريبة الافتراضية للمنتجات الجديدة. تعديلها لا يغيّر المنتجات الموجودة.', 'Set default tax for new products. Existing products are not changed.'], icon: CircleDollarSign,
    fields: [{ key: 'tax', kind: 'number', ar: 'الضريبة الافتراضية %', en: 'Default tax %', min: 0, max: 100, step: 0.01 }],
  },
  {
    id: 'sales', permission: 'settings.sales', title: ['سياسات البيع', 'Sales policies'],
    description: ['تحكم في البيع الآجل، ربط العميل، والحد الأقصى للخصم اليدوي.', 'Control credit sales, customer requirements, and manual discount limits.'], icon: ShoppingBag,
    fields: [
      { key: 'maxDiscount', kind: 'number', ar: 'أقصى خصم يدوي %', en: 'Maximum manual discount %', min: 0, max: 100, step: 0.01 },
      { key: 'allowCredit', kind: 'checkbox', ar: 'السماح بالبيع الآجل', en: 'Allow credit sales' },
      { key: 'customerRequired', kind: 'checkbox', ar: 'إلزام العميل في كل عملية بيع', en: 'Require a customer for every sale' },
    ],
  },
  {
    id: 'receipts', permission: 'settings.receipts', title: ['الفواتير والإيصالات', 'Invoices & receipts'],
    description: ['خصص الرسالة أسفل الإيصال، وحدد فتح الطباعة بعد إتمام البيع.', 'Customize the receipt footer and choose whether to open printing after checkout.'], icon: ReceiptText,
    fields: [
      { key: 'receiptFooter', kind: 'textarea', ar: 'رسالة أسفل الإيصال', en: 'Receipt footer message' },
      { key: 'printAfterSale', kind: 'checkbox', ar: 'فتح الإيصال للطباعة بعد البيع', en: 'Open receipt for printing after sale' },
    ],
  },
  {
    id: 'operations', permission: 'settings.operations', title: ['تشغيل الموقع والكاشير', 'Site & POS operations'],
    description: ['حدد نوع النشاط، وتعليق سلات البيع، والتركيز التلقائي لحقل الباركود.', 'Choose the business mode, held carts, and automatic barcode search focus.'], icon: SlidersHorizontal,
    fields: [
      { key: 'systemMode', kind: 'mode', ar: 'نوع النظام', en: 'System mode' },
      { key: 'holdSales', kind: 'checkbox', ar: 'السماح بتعليق واستئناف سلات البيع', en: 'Allow holding and resuming carts' },
      { key: 'barcodeAutoFocus', kind: 'checkbox', ar: 'التركيز تلقائيًا على البحث والباركود', en: 'Focus barcode search automatically' },
    ],
  },
  {
    id: 'inventory', permission: 'settings.inventory', title: ['سياسات المخزون', 'Inventory policies'],
    description: ['حدد إذا كان النظام يسمح بتسجيل الصرف عند نفاد الرصيد. الأجهزة ذات الرقم التسلسلي تظل محمية.', 'Choose whether stock can be issued below zero. Serialized devices remain protected.'], icon: SlidersHorizontal,
    fields: [{ key: 'allowNegativeStock', kind: 'checkbox', ar: 'السماح بالمخزون السالب', en: 'Allow negative stock' }],
  },
];

const initialSettings: AppSettings = {
  company: 'Nexus ERP POS', legalName: '', phone: '', email: '', address: '', receiptFooter: 'شكرًا لزيارتكم',
  systemMode: 'hybrid', currency: 'EGP', allowCredit: true, customerRequired: false, maxDiscount: 100,
  printAfterSale: false, holdSales: true, barcodeAutoFocus: true, tax: 14, allowNegativeStock: false,
};

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="field"><span>{label}</span>{children}</label>;
}

export default function ServerSettings({ lang, embedded = false, onSaved }: { lang: 'ar' | 'en'; embedded?: boolean; onSaved?: () => void }) {
  const ar = lang === 'ar';
  const [data, setData] = useState<AppSettings | null>(null);
  const [capabilities, setCapabilities] = useState<Capabilities | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loadAttempt, setLoadAttempt] = useState(0);
  const original = useRef<AppSettings | null>(null);

  useEffect(() => {
    let current = true;
    setLoading(true); setError('');
    serverApi<SettingsResponse>('/api/settings/application')
      .then(result => {
        if (!current) return;
        const settings = { ...initialSettings, ...result.settings };
        setData(settings);
        original.current = settings;
        setCapabilities(result.capabilities);
      })
      .catch(cause => { if (current) setError(cause instanceof Error ? cause.message : 'Failed to load settings.'); })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [loadAttempt]);

  const editableGroups = useMemo(() => groupDefinitions.filter(group => capabilities?.[group.id]), [capabilities]);
  const dirtyCount = data && original.current
    ? Object.keys(data).filter(key => data[key] !== original.current?.[key]).length
    : 0;

  useEffect(() => {
    if (!dirtyCount) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirtyCount]);

  function update(key: string, value: string | number | boolean) {
    setData(current => current ? { ...current, [key]: value } : current);
    setNotice('');
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!data || busy || !editableGroups.length || dirtyCount === 0) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const result = await serverApi<{ ok: true; changed: string[] }>('/api/settings/application', {
        method: 'PUT', body: JSON.stringify(data),
      });
      original.current = data;
      setNotice(ar
        ? (result.changed.length ? `تم حفظ ${result.changed.length} إعداد بنجاح.` : 'الإعدادات محدثة بالفعل.')
        : (result.changed.length ? `${result.changed.length} settings saved.` : 'Settings are already up to date.'));
      window.dispatchEvent(new Event('nexus-bootstrap-refresh'));
      onSaved?.();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : (ar ? 'تعذر حفظ الإعدادات.' : 'Could not save settings.'));
    } finally {
      setBusy(false);
    }
  }

  function renderField(field: FieldDefinition) {
    if (!data) return null;
    const label = field[ar ? 'ar' : 'en'];
    if (field.kind === 'checkbox') {
      return <label className="site-setting-toggle" key={field.key}>
        <span><b>{label}</b><small>{ar ? 'يتم تطبيق هذا الخيار على مستوى الموقع.' : 'This option applies across the site.'}</small></span>
        <input type="checkbox" checked={Boolean(data[field.key])} onChange={event => update(field.key, event.target.checked)} />
      </label>;
    }
    if (field.kind === 'mode') {
      return <Field key={field.key} label={label}><select value={String(data[field.key] || 'hybrid')} onChange={event => update(field.key, event.target.value)}>
        <option value="retail">{ar ? 'تجزئة / متجر' : 'Retail / Store'}</option>
        <option value="restaurant">{ar ? 'مطاعم وكافيهات' : 'Restaurant / Cafe'}</option>
        <option value="hybrid">{ar ? 'هجين — تجزئة ومطاعم' : 'Hybrid — retail & restaurant'}</option>
      </select></Field>;
    }
    if (field.kind === 'textarea') {
      return <Field key={field.key} label={label}><textarea rows={3} maxLength={1000} value={String(data[field.key] ?? '')} onChange={event => update(field.key, event.target.value)} /></Field>;
    }
    return <Field key={field.key} label={label}><input
      type={field.kind === 'number' ? 'number' : field.kind}
      min={field.min} max={field.max} step={field.step} maxLength={field.kind === 'number' ? undefined : 1000}
      value={String(data[field.key] ?? '')}
      onChange={event => update(field.key, field.kind === 'number' ? Number(event.target.value) : event.target.value)}
    /></Field>;
  }

  return <div className={embedded ? 'server-settings-embedded' : 'page site-settings-page'}>
    {!embedded && <div className="page-title site-settings-title">
      <div><div className="trail">{ar ? 'لوحة التحكم / إعدادات الموقع' : 'Dashboard / Site settings'}</div>
        <h1>{ar ? 'إعدادات الموقع' : 'Site settings'}</h1>
        <p>{ar ? 'إدارة بيانات النشاط وسياسات البيع والفواتير والتشغيل من مكان واحد.' : 'Manage business identity, sales policies, receipts, and operations in one place.'}</p>
      </div>
      <div className="page-actions"><span className="site-settings-currency"><CircleDollarSign size={16} />{ar ? 'العملة' : 'Currency'}: <b>EGP</b></span></div>
    </div>}

    <div className="site-settings-overview card">
      <div className="site-settings-overview-icon"><Settings2 size={20} /></div>
      <div><b>{ar ? 'تحكم مركزي بصلاحيات دقيقة' : 'Central settings with granular access'}</b>
        <p>{ar ? 'كل قسم مستقل. الأقسام المقفولة للقراءة فقط، ولا يمكن تغييرها من دون صلاحيتها.' : 'Each section has separate access. Locked sections are read-only until the matching permission is granted.'}</p>
      </div>
      <div className="site-settings-access-summary"><ShieldCheck size={16} /><span>{editableGroups.length} / {groupDefinitions.length} {ar ? 'أقسام متاحة للتعديل' : 'sections editable'}</span></div>
    </div>

    {error && <div className="server-error" role="alert">{error}</div>}
    {notice && <div className="server-success" role="status"><CheckCircle2 size={16} />{notice}</div>}
    {loading && <div className="card site-settings-loading" role="status">{ar ? 'جارٍ تحميل إعدادات الموقع…' : 'Loading site settings…'}</div>}
    {!loading && !data && <button type="button" onClick={() => setLoadAttempt(value => value + 1)}>{ar ? 'إعادة تحميل الإعدادات' : 'Retry loading settings'}</button>}

    {!loading && data && capabilities && <form onSubmit={save}>
      <div className="site-settings-grid">
        {groupDefinitions.map(group => {
          const canEdit = capabilities[group.id];
          const Icon = group.icon;
          return <section className={`card site-setting-card ${canEdit ? 'can-edit' : 'read-only'}`} key={group.id}>
            <div className="site-setting-heading">
              <div className="site-setting-icon"><Icon size={19} /></div>
              <div><h2>{group.title[ar ? 0 : 1]}</h2><p>{group.description[ar ? 0 : 1]}</p></div>
              <span className={`site-setting-access ${canEdit ? 'granted' : 'locked'}`}>
                {canEdit ? <><CheckCircle2 size={14} />{ar ? 'مسموح بالتعديل' : 'Edit access'}</> : <><LockKeyhole size={14} />{ar ? 'قراءة فقط' : 'Read only'}</>}
              </span>
            </div>
            {!canEdit && <div className="site-setting-permission-note">
              <LockKeyhole size={15} /><span>{ar ? 'يلزم منح الصلاحية' : 'Requires permission'} <code>{group.permission}</code></span>
            </div>}
            {canEdit ? <fieldset disabled={busy} className="site-setting-fields">
              <div className="site-setting-form-grid">{group.fields.map(renderField)}</div>
              {group.id === 'tax' && <div className="site-setting-currency-note"><CircleDollarSign size={15} />{ar ? 'العملة المستخدمة في الموقع: جنيه مصري (EGP)' : 'Site currency: Egyptian pound (EGP)'}</div>}
            </fieldset> : <div className="site-setting-restricted"><LockKeyhole size={16} /><span>{ar ? 'تفاصيل هذا القسم مخفية عن حسابك. اطلب صلاحية القسم من مسؤول النظام.' : 'This section is hidden for your account. Ask your administrator for access.'}</span></div>}
          </section>;
        })}
      </div>
      <div className="site-settings-savebar card">
        <div><b>{ar ? 'حفظ إعدادات الموقع' : 'Save site settings'}</b><small>{dirtyCount ? `${dirtyCount} ${ar ? 'تغييرات غير محفوظة' : 'unsaved changes'}` : (ar ? 'كل التغييرات محفوظة' : 'All changes saved')}</small></div>
        {dirtyCount > 0 && <button type="button" disabled={busy} onClick={() => { if (original.current) setData({ ...original.current }); setError(''); setNotice(''); }}>{ar ? 'التراجع عن التغييرات' : 'Discard changes'}</button>}
        <button className="primary" disabled={busy || !editableGroups.length || dirtyCount === 0}>
          {busy ? <span className="site-settings-spinner" /> : <Save size={16} />}
          {busy ? (ar ? 'جارٍ الحفظ…' : 'Saving…') : (ar ? 'حفظ التغييرات' : 'Save changes')}
        </button>
      </div>
    </form>}
  </div>;
}
