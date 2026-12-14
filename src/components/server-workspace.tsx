'use client';
import { MIN_PASSWORD_LENGTH } from '@/lib/security/password-policy';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { customerServicePermissions, supervisorPermissions, supportApproverPermissions } from '@/lib/role-presets';
import { serverApi, withQuery } from '@/lib/client-api';
import { useRequestController } from '@/lib/client/use-request-controller';
import { requestId } from '@/lib/client-request-id';
import ServerInvoice from '@/components/server-invoice';
import UserPasswordForm from '@/components/user-password-form';
import FinanceStatementsPanel from '@/components/finance-statements-panel';
import { initialFieldValue } from '@/lib/field-values';
import type { ResourceField } from '@/lib/server/resources';

type Row = Record<string, unknown> & { id: string };
type Lookup = { id: string; name: string };
type Command = { action:string;ar:string;en:string;statuses:string[];body:Record<string,unknown> };
type Data = { title: { ar: string; en: string }; fields: ResourceField[]; rows: Row[]; lookups: Record<string, Lookup[]>; canWrite: boolean; canEdit?:boolean;commands?:Command[]; hasMore?: boolean };
type Bootstrap = {
  actor: { id: string; permissions: string[] }; branches: Lookup[]; warehouses: (Lookup & { branchId: string })[];
  units: Lookup[]; products: (Lookup & { inventoryUnitId: string; salesUnitId: string; sku: string })[];
  selectedBranchId?: string | null;
};
type Props = { view: string; lang: 'ar' | 'en'; bootstrap: Bootstrap; branchId?: string; nodeId?: string };

const permissionDomainNames: Record<string, { ar: string; en: string }> = {
  online: { ar: 'صلاحيات الأونلاين', en: 'Online permissions' },
  salesportal: { ar: 'صفحة السيلز', en: 'Sales portal' },
  devices: { ar: 'الأجهزة والضمان', en: 'Devices and warranty' },
  system: { ar: 'النظام', en: 'System' }, dashboard: { ar: 'لوحة البداية', en: 'Dashboard' },
  products: { ar: 'المنتجات', en: 'Products' }, inventory: { ar: 'المخزون', en: 'Inventory' },
  transfers: { ar: 'تحويلات المخزون', en: 'Transfers' }, purchases: { ar: 'المشتريات', en: 'Purchases' },
  sales: { ar: 'المبيعات', en: 'Sales' }, customers: { ar: 'العملاء', en: 'Customers' },
  suppliers: { ar: 'الموردون', en: 'Suppliers' }, cash: { ar: 'النقدية', en: 'Cash' },
  shifts: { ar: 'الورديات', en: 'Shifts' }, accounting: { ar: 'المحاسبة', en: 'Accounting' },
  reports: { ar: 'التقارير', en: 'Reports' }, users: { ar: 'المستخدمون', en: 'Users' },
  roles: { ar: 'الأدوار', en: 'Roles' }, settings: { ar: 'الإعدادات', en: 'Settings' },
  audit: { ar: 'سجل المراجعة', en: 'Audit log' }, restaurant: { ar: 'المطاعم', en: 'Restaurant' },
  hr: { ar: 'الموارد البشرية', en: 'Human resources' }, notifications: { ar: 'الإشعارات', en: 'Notifications' },
  support: { ar: 'خدمة العملاء والشكاوى', en: 'Customer Service & Complaints' },
};
const supportPermissionNames:Record<string,{ar:string;en:string}>={
  view:{ar:'عرض جميع شكاوى الفرع',en:'View all branch complaints'},
  create:{ar:'إنشاء شكوى ومتابعة طلباتي',en:'Create complaints and track own requests'},
  reply:{ar:'الرد على الشكاوى المسموح بها',en:'Reply to accessible complaints'},
  manage:{ar:'تغيير حالة الشكوى وأهميتها',en:'Change complaint status and priority'},
  approve:{ar:'اعتماد الشكوى أو رفضها',en:'Approve or reject complaints'},
  assign:{ar:'إسناد الشكوى لموظف مختص',en:'Assign complaints to a specialist'},
};
const userRolePresets=[
  {id:'SUPERVISOR',permissions:supervisorPermissions,ar:'مشرف فرع',en:'Branch Supervisor'},
  {id:'CUSTOMER_SERVICE',permissions:customerServicePermissions,ar:'موظف خدمة عملاء',en:'Customer Service'},
  {id:'SUPPORT_APPROVER',permissions:supportApproverPermissions,ar:'مسؤول اعتماد الشكاوى',en:'Complaint Approver'},
];
const permissionActionNames: Record<string, { ar: string; en: string }> = {
  access: { ar: 'دخول وإنشاء ومتابعة طلباتي', en: 'Access and manage my orders' },
  inspect: { ar: 'فحص الأجهزة والصور', en: 'Device inspections' },service: { ar: 'الضمان والصيانة', en: 'Warranty and service' },shipping: { ar: 'التعريفة واعتماد الاستثناءات', en: 'Shipping rates and approvals' },commissions: { ar: 'عمولات السيلز', en: 'Sales commissions' },
  import: { ar: 'استيراد الطلبات', en: 'Import orders' }, prepare: { ar: 'تأكيد وتجهيز', en: 'Confirm & prepare' },
  deliver: { ar: 'تأكيد تسليم العميل', en: 'Confirm delivery' }, finance: { ar: 'تحصيل وتسوية العهدة', en: 'Courier settlements' },
  couriers: { ar: 'إدارة المندوبين', en: 'Manage couriers' }, print: { ar: 'طباعة الطلبات', en: 'Print orders' },
  admin: { ar: 'إدارة النظام', en: 'Administer' }, view: { ar: 'عرض', en: 'View' },
  create: { ar: 'إنشاء', en: 'Create' }, edit: { ar: 'تعديل', en: 'Edit' },
  archive: { ar: 'أرشفة', en: 'Archive' }, receive: { ar: 'استلام', en: 'Receive' },
  issue: { ar: 'صرف', en: 'Issue' }, adjust: { ar: 'تسوية', en: 'Adjust' },
  count: { ar: 'جرد', en: 'Count' }, transfer: { ar: 'تحويل', en: 'Transfer' },
  approve: { ar: 'اعتماد', en: 'Approve' }, dispatch: { ar: 'إرسال', en: 'Dispatch' },
  return: { ar: 'مرتجعات', en: 'Returns' }, discount: { ar: 'خصم', en: 'Discount' },
  void: { ar: 'إلغاء', en: 'Void' }, manage: { ar: 'إدارة', en: 'Manage' },
  move: { ar: 'حركة', en: 'Move' }, open: { ar: 'فتح', en: 'Open' },
  close: { ar: 'إغلاق', en: 'Close' }, journal: { ar: 'قيود يومية', en: 'Journal' },
  reconcile: { ar: 'تسوية بنكية', en: 'Reconcile' }, tables: { ar: 'الطاولات', en: 'Tables' },
  orders: { ar: 'الطلبات', en: 'Orders' }, kitchen: { ar: 'المطبخ', en: 'Kitchen' },
  recipes: { ar: 'الوصفات', en: 'Recipes' }, delivery: { ar: 'التوصيل', en: 'Delivery' },
  identity: { ar: 'بيانات المنشأة', en: 'Business identity' }, tax: { ar: 'الضريبة والعملة', en: 'Tax & currency' },
  sales: { ar: 'سياسات البيع', en: 'Sales policies' }, inventory: { ar: 'سياسات المخزون', en: 'Inventory policies' },
  receipts: { ar: 'الفواتير والإيصالات', en: 'Invoices & receipts' }, operations: { ar: 'التشغيل', en: 'Operations' },
};

function permissionLabel(permission: string, lang: 'ar' | 'en') {
  const [domain, action] = permission.split('.');
  if(domain==='support'&&supportPermissionNames[action])return supportPermissionNames[action][lang];
  const domainName = permissionDomainNames[domain]?.[lang];
  const actionName = permissionActionNames[action]?.[lang];
  return domainName && actionName ? `${actionName} · ${domainName}` : permission;
}

function UserPermissionSummary({ permissions, lang }: { permissions: string[]; lang: 'ar' | 'en' }) {
  const ar = lang === 'ar';
  return <details className="user-permission-summary">
    <summary>{permissions.includes('system.admin') ? (ar ? 'مدير النظام · كل الصلاحيات' : 'Administrator · full access') : `${permissions.length} ${ar ? 'صلاحيات' : 'permissions'}`}</summary>
    <div className="user-permission-tags">{permissions.map(permission => <span key={permission} title={permission}>{permissionLabel(permission, lang)}</span>)}</div>
  </details>;
}

function exportRows(data: Data, lang: 'ar' | 'en') {
  const cell = (value: unknown) => {
    let text = String(value ?? '');
    if (/^(?:[\t\r\n\v\f ]*[=+\-@]|[\t\r\n])/.test(text)) text = `'${text}`;
    return `"${text.replaceAll('"', '""')}"`;
  };
  const rows = [data.fields.map(field => field[lang]), ...data.rows.map(row => data.fields.map(field => row[field.key]))];
  const url = URL.createObjectURL(new Blob(['\uFEFF', rows.map(row => row.map(cell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a'); a.href = url; a.download = 'records.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function localDateTime(value:string){const date=new Date(value);return Number.isFinite(date.getTime())?new Date(date.getTime()-date.getTimezoneOffset()*60000).toISOString().slice(0,16):'';}

export function ServerResourcePage({ resource, lang }: { resource: string; lang: 'ar' | 'en' }) {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState<Record<string, unknown> | null>(null);
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState('');
  const startRequest = useRequestController();
  const ar = lang === 'ar';
  const load = useCallback(async () => {
    const controller = startRequest();
    setLoading(true); setError('');
    try { const result = await serverApi<Data>(`/api/resources/${encodeURIComponent(resource)}?page=${page}`, { signal: controller.signal }); if (!controller.signal.aborted) setData(result); }
    catch (cause) { if (!controller.signal.aborted) { setError(cause instanceof Error ? cause.message : 'Failed to load records'); setData(null); } }
    finally { if (!controller.signal.aborted) setLoading(false); }
  }, [resource, page, startRequest]);
  useEffect(() => { void load(); }, [load]);
  async function save(event: FormEvent) {
    event.preventDefault(); if (!form || busy) return;
    setBusy(true); setError(''); setNotice('');
    try {
      await serverApi(`/api/resources/${resource}`, { method: form.id ? 'PATCH' : 'POST', body: JSON.stringify(Object.fromEntries(Object.entries(form).map(([key,value])=>[key,data?.fields.find(field=>field.key===key)?.type==='datetime-local'&&value?new Date(String(value)).toISOString():value]))) });
      setForm(null); setNotice(ar ? 'تم الحفظ.' : 'Saved.'); await load(); window.dispatchEvent(new Event('gerges-bootstrap-refresh'));
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Save failed'); }
    finally { setBusy(false); }
  }
  function display(row: Row, field: ResourceField) {
    const value = row[field.key];
    if (field.reference) return data?.lookups[field.reference]?.find(option => option.id === value)?.name || String(value || '—');
    if (typeof value === 'boolean') return value ? (ar ? 'نعم' : 'Yes') : (ar ? 'لا' : 'No');
    if (field.type === 'date' && value) return String(value).slice(0, 10);
    return String(value ?? '—');
  }
  async function runCommand(id:string,command:Command){
    if(busy||!window.confirm(command[lang]+'؟'))return;setBusy(true);setError('');
    try{await serverApi('/api/actions/'+command.action,{method:'POST',body:JSON.stringify({id,...command.body,requestKey:requestId()})});setNotice(ar?'تم حفظ العملية.':'Operation saved.');await load();window.dispatchEvent(new Event('gerges-bootstrap-refresh'));}
    catch(cause){setError(cause instanceof Error?cause.message:'Operation failed.');}finally{setBusy(false);}
  }
  const searchTerm = search.trim().toLowerCase();
  const filteredRows = data?.rows.filter(row => data.fields.some(field => display(row, field).toLowerCase().includes(searchTerm))) || [];
  return <div className="page"><div className="page-title"><div><h1>{data?.title[lang] || (ar ? 'السجلات' : 'Records')}</h1><p>{ar ? 'البيانات المحفوظة في النظام' : 'Saved system records'}</p></div><div className="page-actions"><button disabled={loading || busy} onClick={() => void load()}>{ar ? 'تحديث' : 'Refresh'}</button>{data && <button disabled={loading || busy || !data.rows.length} onClick={() => exportRows(data, lang)}>{ar ? 'تصدير الصفحة CSV' : 'Export page CSV'}</button>}{data?.canWrite && <button className="primary" disabled={busy} onClick={() => setForm(Object.fromEntries(data.fields.map(field => [field.key, initialFieldValue(field,data.lookups)])))}>{ar ? 'إضافة' : 'Add'}</button>}</div></div>
    {error && <div className="server-error" role="alert">{error}</div>}{notice && <div className="server-success" role="status">{notice}</div>}
    {form && data && <form className="card server-record-form" onSubmit={save}><h2>{form.id ? (ar ? 'تعديل' : 'Edit') : (ar ? 'سجل جديد' : 'New record')}</h2><div className="form-grid">{data.fields.filter(field=>!field.readOnly).map(field => <label className="field" key={field.key}><span>{field[lang]}</span>{field.type === 'boolean' ? <input type="checkbox" checked={Boolean(form[field.key])} onChange={event => setForm({ ...form, [field.key]: event.target.checked })} /> : field.options || field.reference ? <select required={field.required} value={String(form[field.key] ?? '')} onChange={event => setForm({ ...form, [field.key]: event.target.value })}><option value="">{ar ? 'اختر' : 'Choose'}</option>{field.options?.map(option => <option key={option}>{option}</option>)}{field.reference && data.lookups[field.reference]?.map(option => <option key={option.id} value={option.id}>{option.name}</option>)}</select> : <input required={field.required} maxLength={1000} type={field.type === 'number' ? 'number' : field.type === 'date' ? 'date' : field.type === 'datetime-local' ? 'datetime-local' : 'text'} min={field.min} max={field.max} step={field.type === 'number' ? 'any' : undefined} value={field.type === 'date' ? String(form[field.key] ?? '').slice(0, 10) : field.type==='datetime-local'&&form[field.key]?localDateTime(String(form[field.key])):String(form[field.key] ?? '')} onChange={event => setForm({ ...form, [field.key]: field.type === 'number' ? event.target.value : event.target.value })} />}</label>)}</div><div className="page-actions"><button className="primary" disabled={busy}>{busy ? (ar ? 'جارٍ الحفظ…' : 'Saving…') : (ar ? 'حفظ' : 'Save')}</button><button type="button" disabled={busy} onClick={() => setForm(null)}>{ar ? 'إلغاء' : 'Cancel'}</button></div></form>}
    <section className="card server-records" aria-busy={loading}><label className="field"><span>{ar ? 'بحث في الصفحة الحالية' : 'Search current page'}</span><input type="search" value={search} onChange={event => setSearch(event.target.value)} /></label>{searchTerm && <button type="button" onClick={() => setSearch('')}>{ar ? 'مسح البحث' : 'Clear search'}</button>}{loading ? <p role="status">{ar ? 'جارٍ التحميل…' : 'Loading…'}</p> : data && <><p role="status">{ar ? `معروض ${filteredRows.length} من ${data.rows.length} سجل في هذه الصفحة` : `Showing ${filteredRows.length} of ${data.rows.length} records on this page`}</p>{filteredRows.length ? <div className="table-wrap"><table><thead><tr>{data.fields.map(field => <th key={field.key}>{field[lang]}</th>)}{((data.canWrite&&data.canEdit!==false)||Boolean(data.commands?.length)) && <th>{ar ? 'الإجراءات' : 'Actions'}</th>}</tr></thead><tbody>{filteredRows.map(row => <tr key={row.id}>{data.fields.map(field => <td key={field.key}>{display(row, field)}</td>)}{((data.canWrite&&data.canEdit!==false)||Boolean(data.commands?.length)) && <td>{data.canWrite&&data.canEdit!==false&&<button disabled={busy} onClick={() => setForm({ ...row })}>{ar ? 'تعديل' : 'Edit'}</button>}{data.commands?.filter(command=>command.statuses.includes(String(row.status))).map(command=><button key={command.action+command.en} disabled={busy} onClick={()=>void runCommand(row.id,command)}>{command[lang]}</button>)}</td>}</tr>)}</tbody></table></div> : <div className="empty-state"><p>{searchTerm ? (ar ? 'لا توجد سجلات تطابق البحث في هذه الصفحة. جرّب كلمة أخرى أو انتقل لصفحة أخرى.' : 'No records on this page match your search. Try another term or page.') : (ar ? 'لا توجد سجلات محفوظة في هذه الصفحة.' : 'No saved records on this page.')}</p></div>}<nav className="page-actions" aria-label={ar ? 'صفحات السجلات' : 'Record pages'}><button disabled={loading || busy || page === 0} onClick={() => setPage(value => value - 1)}>{ar ? 'السابق' : 'Previous'}</button><span>{ar ? 'صفحة' : 'Page'} {page + 1}</span><button disabled={loading || busy || !data.hasMore} onClick={() => setPage(value => value + 1)}>{ar ? 'التالي' : 'Next'}</button></nav></>}</section>
  </div>;
}

const f = (key: string, ar: string, en: string, extra: Partial<ResourceField> = {}): ResourceField => ({ key, ar, en, ...extra });
const num = (key: string, ar: string, en: string, min = 0) => f(key, ar, en, { type: 'number', min, required: true });
const ref = (key: string, ar: string, en: string, reference: string) => f(key, ar, en, { type: 'select', reference, required: true });
const views: Record<string, { ar: string; en: string; path: string; key: string; permission?: string; fields: ResourceField[]; columns: ResourceField[] }> = {
  'kitchen-stages':{ar:'مراحل المطبخ والانتقالات المسموحة',en:'Kitchen stages and allowed transitions',path:'/api/restaurant/stages',key:'stages',fields:[],columns:[f('status','المرحلة','Stage'),f('next','المراحل التالية المسموحة','Allowed next stages')]},
  'branch-sales':{ar:'مقارنة مبيعات الفروع — آخر 30 يومًا',en:'Branch sales — last 30 days',path:'/api/reports/operations?reportId=report-branch-sales',key:'rows',fields:[],columns:[f('name','الفرع','Branch'),f('count','الفواتير','Invoices'),f('total','المبيعات','Sales')]},
  'cash-balances':{ar:'أرصدة الورديات والخزائن',en:'Shifts and drawer balances',path:'/api/shifts',key:'shifts',fields:[],columns:[f('branchName','الفرع','Branch'),f('registerName','الخزينة','Register'),f('cashierName','الكاشير','Cashier'),f('status','الحالة','Status'),f('expectedCash','المتوقع','Expected'),f('actualCash','الفعلي','Actual'),f('variance','الفرق','Variance')]},
  'finance-summary': { ar: 'أرصدة القيود المحاسبية المرحّلة فقط', en: 'Posted journal balances only', path: '/api/finance/summary', key: 'balances', fields: [], columns: [f('code', 'الكود', 'Code'), f('name', 'الحساب', 'Account'), f('accountType', 'نوع الحساب', 'Type'), f('debit', 'مدين', 'Debit'), f('credit', 'دائن', 'Credit'), f('balance', 'الرصيد', 'Balance')] },
  'low-stock': { ar: 'أصناف عند الحد الأدنى', en: 'Low stock', path: '/api/inventory/balances?low=true', key: 'balances', fields: [], columns: [f('sku', 'الكود', 'SKU'), f('name', 'المنتج', 'Product'), f('available', 'المتاح', 'Available'), f('minStock', 'الحد الأدنى', 'Minimum'), f('reorderLevel', 'حد إعادة الطلب', 'Reorder level')] },
  products: { ar: 'المنتجات والأسعار', en: 'Products and prices', path: '/api/products', key: 'products', permission: 'products.create', fields: [f('sku', 'الكود', 'SKU', { required: true }), f('name', 'الاسم', 'Name', { required: true }), ref('inventoryUnitId', 'وحدة المخزون', 'Inventory unit', 'units'), ref('salesUnitId', 'وحدة البيع', 'Sales unit', 'units'), ref('branchId', 'فرع السعر', 'Price branch', 'branches'), num('price', 'سعر البيع', 'Sales price'), num('cost', 'التكلفة', 'Cost'), num('taxRate', 'الضريبة %', 'Tax %'), num('minStock', 'الحد الأدنى', 'Minimum stock'), num('reorderLevel', 'إعادة الطلب', 'Reorder level')], columns: [f('sku', 'الكود', 'SKU'), f('name', 'الاسم', 'Name'), f('price', 'السعر', 'Price'), f('stock', 'المتاح', 'Available'), f('archivedAt', 'تاريخ الأرشفة', 'Archived')] },
  inventory: { ar: 'حركات المخزون', en: 'Stock movements', path: '/api/inventory/movements', key: 'movements', permission: 'inventory.adjust', fields: [ref('productId', 'المنتج', 'Product', 'products'), ref('warehouseId', 'المخزن', 'Warehouse', 'warehouses'), ref('unitId', 'الوحدة', 'Unit', 'units'), f('movementType', 'العملية', 'Operation', { options: ['RECEIPT', 'ISSUE', 'WASTE', 'ADJUSTMENT', 'CYCLE_COUNT'] }), f('direction', 'الاتجاه', 'Direction', { options: ['IN', 'OUT'] }), num('quantity', 'الكمية', 'Quantity', 0.000001), num('unitCost', 'تكلفة الوحدة', 'Unit cost'), f('notes', 'ملاحظات', 'Notes')], columns: [f('createdAt', 'التاريخ', 'Date'), f('productName', 'المنتج', 'Product'), f('warehouseName', 'المخزن', 'Warehouse'), f('movementType', 'العملية', 'Operation'), f('baseQuantity', 'الكمية', 'Quantity')] },
  transfers: { ar: 'تحويلات المخزون', en: 'Stock transfers', path: '/api/transfers', key: 'transfers', permission: 'transfers.create', fields: [ref('sourceWarehouseId', 'المخزن المصدر', 'From warehouse', 'warehouses'), ref('destinationWarehouseId', 'المخزن المستلم', 'To warehouse', 'warehouses'), ref('productId', 'المنتج', 'Product', 'products'), ref('unitId', 'الوحدة', 'Unit', 'units'), num('quantity', 'الكمية', 'Quantity', 0.000001), f('notes', 'ملاحظات', 'Notes')], columns: [f('transferNumber', 'رقم التحويل', 'Transfer'), f('sourceWarehouse', 'من', 'From'), f('destinationWarehouse', 'إلى', 'To'), f('status', 'الحالة', 'Status')] },
  sales: { ar: 'فواتير المبيعات', en: 'Sales invoices', path: '/api/sales', key: 'sales', fields: [], columns: [f('saleNumber', 'الفاتورة', 'Invoice'), f('branchName', 'الفرع', 'Branch'), f('customerName', 'العميل', 'Customer'), f('total', 'الإجمالي', 'Total'), f('status', 'الحالة', 'Status'), f('completedAt', 'التاريخ', 'Date')] },
  users: { ar: 'المستخدمون والصلاحيات', en: 'Users and permissions', path: '/api/users', key: 'users', permission: 'users.manage', fields: [f('username', 'اسم الدخول', 'Username', { required: true }), f('displayName', 'الاسم', 'Display name', { required: true }), f('email', 'البريد', 'Email'), f('password', 'كلمة المرور (8 حرفًا على الأقل)', 'Password (at least 8 characters)', { required: true }), ref('branchId', 'الفرع', 'Branch', 'branches')], columns: [f('username', 'اسم الدخول', 'Username'), f('displayName', 'الاسم', 'Name'), f('branchName', 'الفرع', 'Branch'), f('active', 'نشط', 'Active'), f('permissions', 'الصلاحيات', 'Permissions')] },
  notifications: { ar: 'الإشعارات', en: 'Notifications', path: '/api/notifications', key: 'notifications', fields: [], columns: [f('title', 'العنوان', 'Title'), f('body', 'التفاصيل', 'Details'), f('severity', 'الأهمية', 'Severity'), f('createdAt', 'التاريخ', 'Date'), f('readAt', 'تمت القراءة', 'Read')] },
};
const transferActions: Record<string, [string, string, string, string][]> = {
  DRAFT: [['PENDING_APPROVAL', 'طلب اعتماد', 'Request approval', 'transfers.create'], ['CANCELLED', 'إلغاء', 'Cancel', 'transfers.create']],
  PENDING_APPROVAL: [['APPROVED', 'اعتماد', 'Approve', 'transfers.approve'], ['REJECTED', 'رفض', 'Reject', 'transfers.approve']],
  APPROVED: [['LOADED', 'تحميل', 'Dispatch', 'transfers.dispatch'], ['CANCELLED', 'إلغاء', 'Cancel', 'transfers.create']],
  LOADED: [['IN_TRANSIT', 'إرسال', 'Ship', 'transfers.dispatch']], IN_TRANSIT: [['RECEIVED', 'استلام', 'Receive', 'transfers.receive']],
};

export function ServerWorkflowPage({ view, lang, bootstrap, branchId, nodeId }: Props) {
  const [receiptId,setReceiptId]=useState('');
  const [passwordUser, setPasswordUser] = useState<Row | null>(null);
  const [showStatements, setShowStatements] = useState(false);
  const config = views[view]; const ar = lang === 'ar';
  const [rows, setRows] = useState<Row[]>([]); const [error, setError] = useState(''); const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(true); const [busy, setBusy] = useState(false); const [form, setForm] = useState<Record<string, unknown> | null>(null);
  const [permissions, setPermissions] = useState<string[]>([]); const [selectedPermissions, setSelectedPermissions] = useState<string[]>([]);
  const [search, setSearch] = useState(''); const [permissionSearch, setPermissionSearch] = useState('');
  const startRequest = useRequestController();
  const can = (permission: string) => bootstrap.actor.permissions.includes('system.admin') || bootstrap.actor.permissions.includes(permission);
  const canCreate = view === 'inventory' ? ['inventory.adjust', 'inventory.receive', 'inventory.issue', 'inventory.count'].some(can) : Boolean(config.permission && can(config.permission) && (view !== 'users' || can('backend.users')));
  const editingUser = view === 'users' && Boolean(form?.id);
  const lookups: Record<string, Lookup[]> = { branches: bootstrap.branches, warehouses: bootstrap.warehouses, units: bootstrap.units, products: bootstrap.products };
  const load = useCallback(async () => {
    const controller = startRequest();
    setLoading(true); setError('');
    const selectedBranch = view === 'products' ? (bootstrap.selectedBranchId || bootstrap.branches[0]?.id) : ['low-stock', 'branch-sales', 'finance-summary'].includes(view) ? branchId : undefined;
    const queryParams = new URLSearchParams();
    if (selectedBranch) queryParams.set('branchId', selectedBranch);
    if (view === 'sales' && nodeId === 'sales-today') queryParams.set('today', '1');
    if (view === 'finance-summary' && nodeId === 'finance-pnl') queryParams.set('pnl', 'true');
    const path = withQuery(config.path, queryParams);
    try { const result = await serverApi<Record<string, unknown>>(path, { signal: controller.signal }); if (controller.signal.aborted) return; const resultRows = result[config.key]; if (!Array.isArray(resultRows)) throw new Error(ar ? 'استجابة السجلات غير صالحة.' : 'Invalid records response.'); setRows(resultRows as Row[]); setPermissions(Array.isArray(result.permissionCatalog) ? result.permissionCatalog.filter((value): value is string => typeof value === 'string') : []); }
    catch (cause) { if (!controller.signal.aborted) { setError(cause instanceof Error ? cause.message : 'Failed to load'); setRows([]); setPermissions([]); } }
    finally { if (!controller.signal.aborted) setLoading(false); }
  }, [config, view, bootstrap.branches, bootstrap.selectedBranchId, branchId, nodeId, ar, startRequest]);
  useEffect(() => { void load(); }, [load]);
  async function mutate(path: string, body: unknown, method = 'POST') {
    if (busy) return; setBusy(true); setError(''); setNotice('');
    try { await serverApi(path, { method, body: JSON.stringify(body) }); setForm(null); setNotice(ar ? 'تم حفظ العملية.' : 'Operation saved.'); await load(); window.dispatchEvent(new Event('gerges-bootstrap-refresh')); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Operation failed'); }
    finally { setBusy(false); }
  }
  function save(event: FormEvent) {
    event.preventDefault(); if (!form) return;
    if (view === 'users' && selectedPermissions.length === 0) { setError(ar ? 'اختر صلاحية واحدة على الأقل للمستخدم.' : 'Select at least one permission for this user.'); return; }
    const body = { ...form };
    for (const field of config.fields) if (field.type === 'number') body[field.key] = Number(body[field.key]);
    if (view === 'transfers') body.items = [{ productId: body.productId, unitId: body.unitId, quantity: body.quantity }];
    if (view === 'users') body.permissions = selectedPermissions;
    void mutate(editingUser ? `/api/users/${form.id}` : config.path, editingUser ? { permissions: selectedPermissions } : body, form.id ? 'PATCH' : 'POST');
  }
  function editUserPermissions(row: Row) {
    setPasswordUser(null);
    setForm({ id: row.id, username: row.username, displayName: row.displayName });
    setSelectedPermissions(Array.isArray(row.permissions) ? [...row.permissions] : []);
    setPermissionSearch(''); setError(''); setNotice('');
    window.scrollTo(0, 0);
  }
  const display = (value: unknown) => typeof value === 'boolean' ? (value ? (ar ? 'نعم' : 'Yes') : (ar ? 'لا' : 'No')) : Array.isArray(value) ? value.join(', ') : String(value ?? '—');
  const filteredRows = rows.filter(row => config.columns.some(field => display(row[field.key]).toLowerCase().includes(search.trim().toLowerCase())));
  const permissionDomains = Array.from(new Set(permissions.map(permission => permission.split('.')[0])));
  const visiblePermissionDomains = permissionDomains.map(domain => ({
    domain,
    items: permissions.filter(permission => permission.startsWith(`${domain}.`) && `${permissionLabel(permission, lang)} ${permission}`.toLowerCase().includes(permissionSearch.trim().toLowerCase())),
  })).filter(group => group.items.length > 0);
  const hasActions = ['sales', 'transfers', 'products', 'users', 'notifications'].includes(view);
  return <div className="page"><div className="page-title"><div><h1>{view === 'sales' && nodeId === 'sales-today' ? (ar ? 'فواتير اليوم' : "Invoices for today") : view === 'finance-summary' && nodeId === 'finance-pnl' ? (ar ? 'أرصدة الإيرادات والمصروفات من القيود المرحّلة' : 'Revenue and expense balances from posted journals') : config[lang]}</h1>{view === 'users' && <p>{ar ? 'أنشئ حسابًا منفصلًا، اربطه بفرع، وحدد الصلاحيات التي يحتاجها فقط.' : 'Create a separate account, assign its branch, and grant only the access it needs.'}</p>}</div><div className="page-actions"><button disabled={busy || loading} onClick={() => void load()}>{ar ? 'تحديث' : 'Refresh'}</button><button disabled={loading || !rows.length} onClick={() => exportRows({ title: config, rows, fields: config.columns, lookups: {}, canWrite: false }, lang)}>{ar ? 'تصدير CSV' : 'Export CSV'}</button>{canCreate && <button disabled={busy} className="primary" onClick={() => { setPasswordUser(null); setSelectedPermissions([]); setPermissionSearch(''); setError(''); setForm(Object.fromEntries(config.fields.map(field => [field.key, initialFieldValue(field,lookups)]))); }}>{ar ? 'إضافة' : 'Add'}</button>}</div></div>
    {error && <div role="alert" className="server-error">{error}</div>}{notice && <div role="status" className="server-success">{notice}</div>}
    {view === 'users' && passwordUser && bootstrap.actor.permissions.includes('system.admin') && <UserPasswordForm key={passwordUser.id} userId={passwordUser.id} username={String(passwordUser.username)} displayName={String(passwordUser.displayName)} isSelf={passwordUser.id === bootstrap.actor.id} lang={lang} onBusyChange={setBusy} onClose={() => setPasswordUser(null)} onSaved={() => { setPasswordUser(null); setNotice(ar ? 'تم تغيير كلمة المرور. يحتاج المستخدم لتسجيل الدخول بكلمة المرور الجديدة.' : 'Password changed. The user must sign in with the new password.'); }}/>}
    {form && <form className="card server-record-form" onSubmit={save}>{view === 'users' && <div className="user-edit-heading"><h2>{editingUser ? (ar ? 'تعديل صلاحيات المستخدم' : 'Edit user permissions') : (ar ? 'مستخدم جديد' : 'New user')}</h2>{editingUser && <p>{String(form.displayName)} · <bdi>{String(form.username)}</bdi></p>}{editingUser && selectedPermissions.includes('system.admin') && <p>{ar ? 'يجب أن يبقى مسؤول نظام واحد نشط على الأقل.' : 'At least one active administrator must remain.'}</p>}</div>}<div className="form-grid">{config.fields.filter(() => !editingUser).map(field => <label key={field.key} className="field"><span>{field[lang]}</span>{field.options || field.reference ? <select required={field.required} value={String(form[field.key] ?? '')} onChange={event => setForm({ ...form, [field.key]: event.target.value })}><option value="">{ar ? 'اختر' : 'Choose'}</option>{field.options?.map(option => <option key={option}>{option}</option>)}{field.reference && lookups[field.reference]?.map(option => <option value={option.id} key={option.id}>{option.name}</option>)}</select> : <input required={field.required} type={field.key === 'password' ? 'password' : field.key === 'email' ? 'email' : field.type === 'number' ? 'number' : 'text'} autoComplete={field.key === 'password' ? 'new-password' : undefined} minLength={field.key === 'password' ? MIN_PASSWORD_LENGTH : undefined} min={field.min} max={field.max} step="any" value={String(form[field.key] ?? '')} onChange={event => setForm({ ...form, [field.key]: event.target.value })} />}</label>)}</div>{view === 'users' && !editingUser && <><label className="field"><span>{ar?'الدور':'Role'}</span><select value={String(form.rolePreset||'')} onChange={e=>{const preset=userRolePresets.find(item=>item.id===e.target.value);setForm({...form,rolePreset:e.target.value});if(preset)setSelectedPermissions([...preset.permissions]);}}><option value="">{ar?'صلاحيات مخصصة':'Custom permissions'}</option>{userRolePresets.filter(preset=>preset.permissions.every(permission=>permissions.includes(permission))).map(preset=><option value={preset.id} key={preset.id}>{ar?preset.ar:preset.en}</option>)}</select></label>{form.rolePreset==='CUSTOMER_SERVICE'&&<p className="permission-preset-note">{ar?'موظف خدمة العملاء يتابع شكاوى الفرع ويرد عليها ويغيّر حالتها وأهميتها، دون صلاحية اعتماد الشكوى.':'Customer service can view and handle branch complaints, but cannot approve them.'}</p>}{form.rolePreset==='SUPPORT_APPROVER'&&<p className="permission-preset-note">{ar?'مسؤول الاعتماد يرى شكاوى الفرع ويعتمدها أو يرفضها فقط.':'The approver can review and approve or reject branch complaints.'}</p>}</>}{view === 'users' && <fieldset disabled={Boolean(form.rolePreset)} className="permission-picker"><legend>{ar ? 'تحديد صلاحيات الحساب' : 'Choose account permissions'}</legend><div className="permission-picker-toolbar"><label className="field"><span>{ar ? 'بحث في الصلاحيات' : 'Search permissions'}</span><input type="search" value={permissionSearch} onChange={event => setPermissionSearch(event.target.value)} placeholder={ar ? 'مثال: مخزون، مبيعات، خدمة عملاء' : 'For example: inventory, sales, customer service'} /></label><div className="permission-picker-summary"><b>{ar ? 'الصلاحيات المحددة' : 'Selected permissions'}</b><strong>{selectedPermissions.length} / {permissions.length}</strong></div><div className="permission-picker-global"><button type="button" disabled={busy || !permissions.length} onClick={() => setSelectedPermissions(permissions)}>{ar ? 'تحديد الكل' : 'Select all'}</button><button type="button" disabled={busy || !selectedPermissions.length} onClick={() => setSelectedPermissions([])}>{ar ? 'مسح التحديد' : 'Clear selection'}</button></div></div><div className="permission-domain-grid">{visiblePermissionDomains.map(group => { const groupName = permissionDomainNames[group.domain]?.[lang] || group.domain; const allSelected = group.items.every(permission => selectedPermissions.includes(permission)); return <details className="permission-domain" key={group.domain} open={Boolean(permissionSearch.trim())}><summary className="permission-domain-summary"><b>{groupName}</b><span>{group.items.filter(permission => selectedPermissions.includes(permission)).length} / {group.items.length}</span><span className="permission-domain-hint">{ar ? 'عرض الصلاحيات' : 'Show permissions'}</span></summary><div className="permission-domain-actions"><button type="button" disabled={busy} onClick={() => setSelectedPermissions(values => allSelected ? values.filter(permission => !group.items.includes(permission)) : Array.from(new Set([...values, ...group.items])))}>{allSelected ? (ar ? 'إلغاء المجموعة' : 'Clear group') : (ar ? 'اختيار المجموعة' : 'Select group')}</button></div><div className="permission-domain-items">{group.items.map(permission => <label className="permission-choice" key={permission}><input type="checkbox" checked={selectedPermissions.includes(permission)} onChange={event => setSelectedPermissions(values => event.target.checked ? Array.from(new Set([...values, permission])) : values.filter(value => value !== permission))} /><span>{permissionLabel(permission, lang)}</span><small>{permission}</small></label>)}</div></details>; })}{!visiblePermissionDomains.length && <p className="dashboard-empty">{ar ? 'لا توجد صلاحيات مطابقة للبحث.' : 'No permissions match your search.'}</p>}</div></fieldset>}<div className="page-actions"><button className="primary" disabled={busy}>{ar ? 'حفظ' : 'Save'}</button><button type="button" disabled={busy} onClick={() => setForm(null)}>{ar ? 'إلغاء' : 'Cancel'}</button></div></form>}
    {receiptId&&<ServerInvoice key={receiptId} saleId={receiptId} lang={lang} onClose={()=>setReceiptId('')}/>}<section className={`card server-records ${view === 'users' ? 'users-records' : ''}`}><label className="field"><span>{ar ? 'بحث' : 'Search'}</span><input value={search} onChange={event => setSearch(event.target.value)} /></label>{loading ? <p role="status">{ar ? 'جارٍ التحميل…' : 'Loading…'}</p> : <div className="table-wrap"><table><thead><tr>{config.columns.map(field => <th key={field.key}>{field[lang]}</th>)}{hasActions && <th>{ar ? 'الإجراءات' : 'Actions'}</th>}</tr></thead><tbody>{filteredRows.map((row,index) => <tr key={row.id || String(row.status ?? row.code ?? index)}>{config.columns.map(field => <td key={field.key}>{view === 'users' && field.key === 'permissions' ? <UserPermissionSummary permissions={Array.isArray(row.permissions) ? row.permissions : []} lang={lang}/> : display(row[field.key])}</td>)}{hasActions && <td><div className="page-actions">{view === 'sales'&&<button onClick={()=>setReceiptId(row.id)}>{ar?'عرض وطباعة الفاتورة':'View / print invoice'}</button>}{view === 'transfers' && transferActions[String(row.status)]?.filter(([, , , permission]) => can(permission)).map(([status, arLabel, enLabel]) => <button key={status} disabled={busy} onClick={() => void mutate(`/api/transfers/${row.id}/status`, { status })}>{ar ? arLabel : enLabel}</button>)}{view === 'products' && !row.archivedAt && <>{can('products.edit') && <button disabled={busy} onClick={() => setForm({ ...row, branchId: (bootstrap.selectedBranchId || bootstrap.branches[0]?.id || '') })}>{ar ? 'تعديل' : 'Edit'}</button>}{can('products.archive') && <button disabled={busy} onClick={() => { if (window.confirm(ar ? 'أرشفة هذا المنتج؟' : 'Archive this product?')) void mutate('/api/products', { id: row.id }, 'DELETE'); }}>{ar ? 'أرشفة' : 'Archive'}</button>}</>}{view === 'users' && can('users.manage') && row.canManage === true && <><button className="primary" disabled={busy} onClick={() => editUserPermissions(row)}>{ar ? 'تعديل الصلاحيات' : 'Edit permissions'}</button>{bootstrap.actor.permissions.includes('system.admin') && <button disabled={busy} onClick={() => { setForm(null); setError(''); setNotice(''); setPasswordUser(row); window.scrollTo(0, 0); }}>{ar ? 'تغيير كلمة المرور' : 'Change password'}</button>}{row.id !== bootstrap.actor.id && <button disabled={busy} onClick={() => void mutate(`/api/users/${row.id}`, { active: !row.active }, 'PATCH')}>{row.active ? (ar ? 'إيقاف' : 'Disable') : (ar ? 'تفعيل' : 'Enable')}</button>}</>}{view === 'notifications' && !row.readAt && <button disabled={busy} onClick={() => void mutate('/api/notifications', { id: row.id }, 'PATCH')}>{ar ? 'تمت القراءة' : 'Mark read'}</button>}</div></td>}</tr>)}</tbody></table>{!filteredRows.length && <p role="status">{search.trim() ? (ar ? 'لا توجد نتائج مطابقة للبحث.' : 'No records match your search.') : (ar ? 'لا توجد سجلات محفوظة.' : 'No saved records.')}</p>}</div>}</section>
    {view === 'finance-summary' && (
      <div style={{ marginTop: 16 }}>
        <div className="page-actions" style={{ marginBottom: 12 }}>
          <button type="button" className={showStatements ? '' : 'primary'} onClick={() => setShowStatements(v => !v)}>
            {showStatements
              ? (ar ? 'إخفاء القوائم المالية التفصيلية ودفتر الأستاذ' : 'Hide Detailed Financial Statements & General Ledger')
              : (ar ? 'عرض القوائم المالية التفصيلية ودفتر الأستاذ العام' : 'Open Detailed Financial Statements & General Ledger')}
          </button>
        </div>
        {showStatements && <FinanceStatementsPanel lang={lang} branchId={branchId} initialTab={nodeId === 'finance-pnl' ? 'pnl' : 'trial'} />}
      </div>
    )}
  </div>;
}
