'use client';

import { useState, type ChangeEvent } from "react";
import { parseCsvRecords } from "@/lib/domain/csv";
import { Download } from "lucide-react";
import type { ServerBootstrap, OnlineImportOrder, Lang, OnlineImportResult } from '@/features/retail/models';
import { downloadText, money } from '@/features/retail/utilities';
import { Field } from '@/features/retail/ui-states';

export function parseOnlineOrdersCsv(text: string, bootstrap: ServerBootstrap): OnlineImportOrder[] {
    const records = parseCsvRecords(text);
    if (records.length < 2)
        throw new Error('يجب أن يحتوي الملف على عناوين وأمر واحد على الأقل.');
    const headers = records[0].map(header => header.trim().toLowerCase());
    const required = ['platform', 'order_id', 'branch_code', 'warehouse_code', 'sku', 'quantity', 'payment_method', 'expected_total'];
    const duplicates = headers.filter((header, index) => headers.indexOf(header) !== index);
    if (duplicates.length)
        throw new Error(`عناوين أعمدة مكررة: ${duplicates.join(', ')}`);
    const missing = required.filter(header => !headers.includes(header));
    if (missing.length)
        throw new Error(`أعمدة CSV المطلوبة غير موجودة: ${missing.join(', ')}`);
    if (records.length - 1 > 500)
        throw new Error('الحد الأقصى للملف 500 صف منتجات.');
    const column = (row: string[], name: string) => row[headers.indexOf(name)]?.trim() || '';
    const grouped = new Map<string, OnlineImportOrder>();
    for (let index = 1; index < records.length; index++) {
        const row = records[index];
        const rowNumber = index + 1;
        const platform = column(row, 'platform');
        const orderId = column(row, 'order_id');
        const branchCode = column(row, 'branch_code');
        const warehouseCode = column(row, 'warehouse_code');
        const sku = column(row, 'sku');
        const quantity = Number(column(row, 'quantity'));
        const paymentMethod = column(row, 'payment_method').toUpperCase();
        const expectedTotal = Number(column(row, 'expected_total'));
        const fail = (message: string): never => { throw new Error(`صف CSV ${rowNumber}: ${message}`); };
        if (!platform || platform.length > 80)
            fail('اسم المنصة مطلوب (حتى 80 حرفًا).');
        if (!orderId || orderId.length > 120)
            fail('رقم الطلب مطلوب (حتى 120 حرفًا).');
        const branch = bootstrap.branches.find(item => item.code.toLowerCase() === branchCode.toLowerCase());
        if (!branch)
            throw new Error(`صف CSV ${rowNumber}: كود الفرع غير موجود: ${branchCode}`);
        const warehouse = bootstrap.warehouses.find(item => item.branchId === branch.id && item.code.toLowerCase() === warehouseCode.toLowerCase());
        if (!warehouse)
            throw new Error(`صف CSV ${rowNumber}: كود المخزن غير موجود داخل الفرع: ${warehouseCode}`);
        const product = bootstrap.products.find(item => item.sku.toLowerCase() === sku.toLowerCase() && item.hasPrice);
        if (!product)
            throw new Error(`صف CSV ${rowNumber}: لا يوجد سعر بيع خادمي للصنف: ${sku}`);
        if (!Number.isFinite(quantity) || quantity <= 0)
            fail('الكمية يجب أن تكون أكبر من صفر.');
        if (!['CASH', 'CARD', 'BANK', 'WALLET'].includes(paymentMethod))
            fail('طريقة الدفع يجب أن تكون CASH أو CARD أو BANK أو WALLET.');
        if (!Number.isFinite(expectedTotal) || expectedTotal <= 0)
            fail('الإجمالي المتوقع يجب أن يكون أكبر من صفر.');
        const key = `${platform.toLowerCase()}\u0000${orderId.toLowerCase()}`;
        let order = grouped.get(key);
        if (order) {
            if (order.branchId !== branch.id || order.warehouseId !== warehouse.id || order.paymentMethod !== paymentMethod || Math.abs(order.expectedTotal - expectedTotal) > 0.001)
                fail('بيانات الطلب (الفرع أو المخزن أو الدفع أو الإجمالي) مختلفة بين صفوفه.');
        }
        else {
            if (grouped.size >= 100)
                fail('الحد الأقصى 100 طلب في الملف.');
            order = { platform, externalOrderReference: orderId, branchId: branch.id, warehouseId: warehouse.id, paymentMethod: paymentMethod as OnlineImportOrder['paymentMethod'], expectedTotal, notes: column(row, 'notes') || undefined, items: [] };
            grouped.set(key, order);
        }
        order.items.push({ productId: product.id, unitId: product.salesUnitId || product.inventoryUnitId, quantity });
    }
    return Array.from(grouped.values());
}

export function OnlineImportPage({ lang, serverBootstrap }: {
    lang: Lang;
    serverBootstrap?: ServerBootstrap | null;
}) {
    const ar = lang === 'ar';
    const [orders, setOrders] = useState<OnlineImportOrder[]>([]);
    const [filename, setFilename] = useState('');
    const [results, setResults] = useState<OnlineImportResult[]>([]);
    const [loading, setLoading] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [message, setMessage] = useState('');
    const template = () => downloadText('online-orders-template.csv', '\uFEFFplatform,order_id,branch_code,warehouse_code,sku,quantity,payment_method,expected_total,notes\r\n', 'text/csv;charset=utf-8');
    const chooseFile = async (event: ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        if (!file)
            return;
        setLoading(true);
        setError('');
        setMessage('');
        setOrders([]);
        setResults([]);
        setFilename(file.name);
        try {
            if (file.size > 2 * 1024 * 1024)
                throw new Error(ar ? 'حجم الملف يتجاوز 2 ميجابايت.' : 'File size exceeds 2 MB.');
            if (!serverBootstrap || serverBootstrap.catalogLoaded === false)
                throw new Error(ar ? 'بيانات الخادم غير جاهزة.' : 'Server catalog is not available.');
            const parsed = parseOnlineOrdersCsv(await file.text(), serverBootstrap);
            setOrders(parsed);
            setMessage(`${ar ? 'تمت مراجعة الملف' : 'CSV validated'}: ${parsed.length} ${ar ? 'طلب' : 'orders'}.`);
        }
        catch (cause) {
            setFilename('');
            setError(cause instanceof Error ? cause.message : 'تعذر قراءة ملف CSV.');
        }
        finally {
            setLoading(false);
            event.target.value = '';
        }
    };
    const upload = async () => {
        if (!orders.length)
            return;
        if (!window.confirm(ar ? `سيتم إنشاء ${orders.length} فاتورة أونلاين وتحديث المخزون. تتابع؟` : `This will create ${orders.length} online sales and update inventory. Continue?`))
            return;
        setBusy(true);
        setError('');
        setMessage('');
        try {
            const response = await fetch('/api/sales/import', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ orders }) });
            const payload = await response.json().catch(() => ({}));
            if (!response.ok)
                throw new Error(payload.error || 'تعذر استيراد الطلبات.');
            if (!Array.isArray(payload.results))
                throw new Error(ar ? 'استجابة الاستيراد غير صالحة.' : 'The import response was invalid.');
            setResults(payload.results);
            setOrders([]);
            setMessage(`${ar ? 'تم استيراد' : 'Imported'} ${payload.imported} ${ar ? 'طلب' : 'orders'} — ${ar ? 'فشل' : 'failed'} ${payload.failed}.`);
            window.dispatchEvent(new Event('gerges-bootstrap-refresh'));
        }
        catch (cause) {
            setError(cause instanceof Error ? cause.message : 'تعذر استيراد الطلبات.');
        }
        finally {
            setBusy(false);
        }
    };
    return <div className="page"><div className="page-title"><div><div className="trail">{ar ? 'تقارير الأونلاين' : 'Online reports'}</div><h1>{ar ? 'استيراد طلبات الأونلاين من CSV' : 'Import online orders from CSV'}</h1><p>{ar ? 'ملف طلبات خارجي يُطابق أكواد الفروع والمخازن والأصناف مع قاعدة البيانات قبل إنشاء الفواتير.' : 'Validate external order CSV against database branches, warehouses, products, prices and quantities before posting.'}</p></div><div className="page-actions"><button onClick={template}><Download size={16}/>{ar ? 'تنزيل القالب' : 'Download template'}</button></div></div>
    <div className="card"><p>{ar ? 'الأعمدة المطلوبة: platform, order_id, branch_code, warehouse_code, sku, quantity, payment_method, expected_total. كرر order_id وبقية بيانات الطلب لكل صنف. يجب أن يساوي expected_total السعر والضريبة المحسوبين من الخادم.' : 'Required columns: platform, order_id, branch_code, warehouse_code, sku, quantity, payment_method, expected_total. Repeat order details for each item. expected_total must match server-calculated prices and tax.'}</p><p>{ar ? 'طرق الدفع المسموحة: CASH أو CARD أو BANK أو WALLET. حتى 500 صنف و100 طلب في الملف. الطلبات الناجحة لا تتكرر عند إعادة الاستيراد.' : 'Accepted methods: CASH, CARD, BANK, or WALLET. Up to 500 item rows and 100 orders per file. Successfully imported platform/order IDs cannot be imported twice.'}</p><div className="form-grid"><Field label={ar ? 'ملف CSV (فواصل عادية)' : 'CSV file (comma-delimited)'}><input type="file" accept=".csv,text/csv" onChange={event => void chooseFile(event)} disabled={loading || busy}/></Field><div className="field"><span>{ar ? 'الملف المحدد' : 'Selected file'}</span><strong>{filename || '—'}</strong></div></div></div>
    {error && <div className="server-error" role="alert">{error}</div>}{(loading || message) && <div className="success-banner" role="status">{loading ? (ar ? 'جارٍ فحص الملف…' : 'Validating…') : message}</div>}
    {orders.length > 0 && <><div className="report-kpis"><div className="card"><span>{ar ? 'طلبات جاهزة' : 'Ready orders'}</span><strong>{orders.length}</strong></div><div className="card"><span>{ar ? 'بنود المنتجات' : 'Item rows'}</span><strong>{orders.reduce((sum, order) => sum + order.items.length, 0)}</strong></div></div><div className="card table-card"><div className="card-head"><h3>{ar ? 'معاينة قبل الاستيراد' : 'Preview before import'}</h3><span>{orders.length}</span></div><div className="table-wrap"><table><thead><tr><th>{ar ? 'المنصة' : 'Platform'}</th><th>{ar ? 'رقم الطلب' : 'Order ID'}</th><th>{ar ? 'الفرع' : 'Branch'}</th><th>{ar ? 'أصناف' : 'Items'}</th><th>{ar ? 'الإجمالي للتحقق' : 'Expected total'}</th></tr></thead><tbody>{orders.map(order => <tr key={`${order.platform}-${order.externalOrderReference}`}><td>{order.platform}</td><td>{order.externalOrderReference}</td><td>{serverBootstrap?.branches.find(branch => branch.id === order.branchId)?.name}</td><td>{order.items.length}</td><td>{money(order.expectedTotal)} ج.م</td></tr>)}</tbody></table></div><div className="page-actions"><button className="primary" onClick={() => void upload()} disabled={busy || loading}>{busy ? (ar ? 'جارٍ الاستيراد…' : 'Importing…') : (ar ? 'تأكيد استيراد الطلبات' : 'Import orders')}</button></div></div></>}
    {results.length > 0 && <div className="card table-card"><div className="card-head"><h3>{ar ? 'نتائج الاستيراد' : 'Import results'}</h3><span>{results.filter(result => result.success).length}/{results.length}</span></div><div className="table-wrap"><table><thead><tr><th>{ar ? 'رقم الطلب' : 'Order ID'}</th><th>{ar ? 'النتيجة' : 'Result'}</th><th>{ar ? 'الفاتورة' : 'Sale number'}</th><th>{ar ? 'الإجمالي' : 'Total'}</th><th>{ar ? 'الخطأ' : 'Error'}</th></tr></thead><tbody>{results.map((result, index) => <tr key={`${result.externalOrderReference}-${index}`}><td>{result.externalOrderReference}</td><td><span className={`status ${result.success ? 'ok' : 'off'}`}>{result.success ? (ar ? 'تم' : 'Imported') : (ar ? 'فشل' : 'Failed')}</span></td><td>{result.saleNumber || '—'}</td><td>{result.total === undefined ? '—' : `${money(result.total)} ج.م`}</td><td>{result.error || '—'}</td></tr>)}</tbody></table></div></div>}
  </div>;
}
