'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { serverApi } from '@/lib/client-api';
import { useDialogAccessibility } from '@/lib/client/use-dialog-accessibility';
import type { InvoiceReceiptData } from '@/lib/receipt';
import { printDirectWebSerial, printThermalViaBrowser, type ReceiptData } from '@/lib/client/thermal-printer';
import { Printer, Zap, X, RefreshCw, CheckCircle2, FileText, Receipt, Copy, Check } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';

export function formatSaleNumberDisplay(rawId: string): string {
  if (!rawId) return '';
  if (rawId.startsWith('SAL-') && rawId.length > 20) {
    const parts = rawId.split('-');
    if (parts[1]) {
      return `SAL-${parts[1].toUpperCase()}`;
    }
  }
  return rawId;
}

export default function ServerInvoice({
  saleId,
  lang,
  autoPrint = false,
  onClose
}: {
  saleId: string;
  lang: 'ar' | 'en';
  autoPrint?: boolean;
  onClose?: () => void;
}) {
  const ar = lang === 'ar';
  const dialogRef = useDialogAccessibility(Boolean(onClose), () => onClose?.());
  const [invoice, setInvoice] = useState<InvoiceReceiptData | null>(null);
  const [error, setError] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [layout, setLayout] = useState<'a4' | 'thermal'>('a4');
  const [copied, setCopied] = useState(false);
  const printed = useRef('');

  useEffect(() => {
    let alive = true;
    setInvoice(null);
    setError('');
    serverApi<InvoiceReceiptData>('/api/sales/' + saleId)
      .then(data => {
        if (alive) setInvoice(data);
      })
      .catch(cause => {
        if (alive) setError(cause.message);
      });
    return () => {
      alive = false;
    };
  }, [saleId, attempt]);

  const money = (value: number) =>
    Number(value).toLocaleString(ar ? 'ar-EG' : 'en-EG', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });

  const getReceiptPayload = (): ReceiptData | null => {
    if (!invoice) return null;
    return {
      companyName: invoice.company,
      branchName: invoice.branch,
      taxNumber: invoice.taxNumber || undefined,
      invoiceNumber: invoice.id,
      date: new Date(invoice.date).toLocaleString(ar ? 'ar-EG' : 'en-GB'),
      items: invoice.items.map(it => ({
        name: it.name,
        quantity: Number(it.quantity),
        unitPrice: Number(it.unitPrice),
        total: Number(it.total)
      })),
      subtotal: Number(invoice.subtotal),
      discountTotal: Number(invoice.discount),
      taxTotal: Number(invoice.vat),
      total: Number(invoice.total),
      paymentMethod: invoice.payment,
      footerMessage: invoice.footer
    };
  };

  const handleSilentPrint = async () => {
    const payload = getReceiptPayload();
    if (!payload) return;
    setStatusMsg(ar ? 'جارٍ إرسال الإيصال للطابعة الحرارية…' : 'Printing thermal receipt…');
    try {
      await printThermalViaBrowser(payload, '80mm');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : (ar ? 'تعذر فتح نافذة الطباعة.' : 'Could not open the print window.'));
    } finally {
      setStatusMsg('');
    }
  };

  const handleDirectEscPos = async () => {
    const payload = getReceiptPayload();
    if (!payload) return;
    try {
      setStatusMsg(ar ? 'جارٍ الاتصال بطابعة الـ USB/Serial…' : 'Connecting to thermal printer…');
      await printDirectWebSerial(payload, 80);
      setStatusMsg(ar ? 'تمت الطباعة بنجاح!' : 'Printed successfully!');
      setTimeout(() => setStatusMsg(''), 3000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذرت الطباعة المباشرة.');
      setStatusMsg('');
    }
  };

  const handleBrowserPrint = (targetLayout?: 'a4' | 'thermal') => {
    if (targetLayout && targetLayout !== layout) {
      setLayout(targetLayout);
      setTimeout(() => window.print(), 80);
    } else {
      window.print();
    }
  };

  const handleCopyId = async () => {
    if (!invoice?.id) return;
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(invoice.id);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }
    } catch {
      // fallback
    }
  };

  useEffect(() => {
    if (invoice && autoPrint && printed.current !== invoice.id) {
      printed.current = invoice.id;
      void handleSilentPrint();
    }
  }, [invoice, autoPrint]);

  const displayId = invoice ? formatSaleNumberDisplay(invoice.id) : '';

  // This QR contains receipt details; it does not certify a tax-authority submission.
  const qrPayload = invoice
    ? JSON.stringify({
        seller: invoice.company,
        date: new Date(invoice.date).toISOString(),
        invoiceNumber: invoice.id,
        total: invoice.total.toFixed(2),
        vat: invoice.vat.toFixed(2)
      })
    : '';

  const modalNode = (
    <div className="invoice-modal-backdrop" dir={ar ? 'rtl' : 'ltr'} style={{ zIndex: 12200 }}>
      <div ref={dialogRef} tabIndex={-1} className="invoice-modal-container" role={onClose ? 'dialog' : undefined} aria-modal={onClose ? true : undefined} aria-label={ar ? 'معاينة الفاتورة' : 'Invoice preview'}>
        {/* Top Control Bar */}
        <header className="invoice-modal-toolbar no-print">
          <div className="invoice-modal-title-group">
            <b>{ar ? 'معاينة وطباعة الفاتورة' : 'Invoice Preview & Print'}</b>
            {invoice && (
              <>
                <code className="invoice-modal-badge" title={invoice.id}>
                  {displayId}
                </code>
                <span className="invoice-modal-total-pill">
                  {money(invoice.total)} {ar ? 'ج.م' : 'EGP'}
                </span>
              </>
            )}
          </div>

          {/* Layout switcher: A4 vs Thermal 80mm */}
          <div className="invoice-layout-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={layout === 'a4'}
              className={`invoice-layout-tab ${layout === 'a4' ? 'active' : ''}`}
              onClick={() => setLayout('a4')}
            >
              <FileText size={14} />
              <span>{ar ? 'فاتورة A4 قياسية' : 'Standard A4'}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={layout === 'thermal'}
              className={`invoice-layout-tab ${layout === 'thermal' ? 'active' : ''}`}
              onClick={() => setLayout('thermal')}
            >
              <Receipt size={14} />
              <span>{ar ? 'إيصال حراري 80mm' : 'Thermal 80mm'}</span>
            </button>
          </div>

          {/* Action buttons */}
          <div className="invoice-modal-actions">
            <button
              type="button"
              className="invoice-action-btn btn-browser primary"
              disabled={!invoice}
              onClick={() => handleBrowserPrint()}
              title={ar ? 'طباعة عبر المتصفح (A4 أو ليزر)' : 'Print via Browser'}
            >
              <Printer size={15} />
              <span>{layout === 'a4' ? (ar ? 'طباعة المتصفح (A4)' : 'Browser Print (A4)') : (ar ? 'طباعة المتصفح' : 'Browser Print')}</span>
            </button>

            <button
              type="button"
              className="invoice-action-btn btn-thermal secondary"
              disabled={!invoice}
              onClick={() => void handleSilentPrint()}
              title={ar ? 'طباعة فورية لرول الطابعة الحرارية 80mm' : 'Print to 80mm thermal roll'}
            >
              <Receipt size={15} />
              <span>{ar ? 'طباعة حرارية 80mm' : 'Thermal 80mm'}</span>
            </button>

            <button
              type="button"
              className="invoice-action-btn btn-escpos escpos"
              disabled={!invoice}
              onClick={() => void handleDirectEscPos()}
              title={ar ? 'طباعة مباشرة صامتة بدون حوار عبر WebSerial' : 'Direct ESC/POS via WebSerial'}
            >
              <Zap size={14} color="#facc15" />
              <span>{ar ? 'طباعة مباشرة (ESC/POS)' : 'Direct ESC/POS'}</span>
            </button>

            {onClose && (
              <button
                type="button"
                className="invoice-action-btn btn-close close"
                onClick={onClose}
                aria-label={ar ? 'إغلاق نافذة الطباعة' : 'Close print view'}
                title={ar ? 'إغلاق' : 'Close'}
              >
                <X size={15} />
                <span>{ar ? 'إغلاق' : 'Close'}</span>
              </button>
            )}
          </div>

          {statusMsg && (
            <div className="invoice-modal-status-msg" role="status">
              <CheckCircle2 size={14} />
              <span>{statusMsg}</span>
            </div>
          )}

          {error && (
            <div className="invoice-modal-error" role="alert">
              <span>{error}</span>
              <button type="button" onClick={() => setAttempt(v => v + 1)}>
                <RefreshCw size={12} /> {ar ? 'إعادة المحاولة' : 'Retry'}
              </button>
            </div>
          )}
        </header>

        {/* Paper Sheet Preview on Screen & Printing Target */}
        {invoice && (
          <div className="invoice-sheet-wrapper">
            {layout === 'a4' ? (
              /* A4 Professional Tax Invoice Layout */
              <article className="invoice-document a4-document" dir={ar ? 'rtl' : 'ltr'}>
                {/* Header */}
                <header className="a4-header">
                  <div className="a4-brand-block">
                    {invoice.logoUrl && (
                      <img
                        src={invoice.logoUrl}
                        alt={invoice.company}
                        style={{ maxHeight: 54, maxWidth: 160, objectFit: 'contain', marginBottom: 6, borderRadius: 8 }}
                        onError={event => { event.currentTarget.style.display = 'none'; }}
                      />
                    )}
                    <h1 className="a4-company-name">{invoice.company}</h1>
                    <div className="a4-doc-type">{ar ? 'فاتورة ضريبية مبسطة (مبيعات)' : 'Simplified Tax Invoice'}</div>
                    <div className="a4-company-meta">
                      <span>{ar ? 'الفرع:' : 'Branch:'} {invoice.branch}</span>
                      <span className="dot-sep">•</span>
                      <span>{invoice.channel === 'ONLINE' ? (ar ? 'طلب أونلاين' : 'Online Order') : (ar ? 'نقطة بيع كاشير (POS)' : 'Point of Sale (POS)')}</span>
                      {invoice.taxNumber && <><span className="dot-sep">•</span><span>{ar ? 'الرقم الضريبي:' : 'Tax ID:'} {invoice.taxNumber}</span></>}
                      {invoice.commercialRegister && <><span className="dot-sep">•</span><span>{ar ? 'السجل التجاري:' : 'CR:'} {invoice.commercialRegister}</span></>}
                    </div>
                    {(invoice.companyPhone || invoice.companyAddress) && (
                      <div className="a4-company-meta" style={{ marginTop: 2 }}>
                        {invoice.companyPhone && <span>{invoice.companyPhone}</span>}
                        {invoice.companyPhone && invoice.companyAddress && <span className="dot-sep">•</span>}
                        {invoice.companyAddress && <span>{invoice.companyAddress}</span>}
                      </div>
                    )}
                  </div>
                  <div className="a4-qr-block">
                    <QRCodeSVG value={qrPayload} size={88} level="M" />
                    <small>{ar ? 'بيانات الفاتورة' : 'Invoice details'}</small>
                  </div>
                </header>

                <div className="a4-divider" />

                {/* Metadata Grid */}
                <section className="a4-meta-grid">
                  <div className="a4-meta-card">
                    <span className="meta-label">{ar ? 'رقم الفاتورة' : 'Invoice Number'}</span>
                    <b className="meta-value-highlight">{displayId}</b>
                    <small className="meta-sub-id" title={invoice.id}>{invoice.id}</small>
                  </div>
                  <div className="a4-meta-card">
                    <span className="meta-label">{ar ? 'تاريخ ووقت الإصدار' : 'Issue Date & Time'}</span>
                    <b className="meta-value">{new Date(invoice.date).toLocaleString(ar ? 'ar-EG' : 'en-GB')}</b>
                    <small className="meta-sub">{ar ? 'توقيت القاهرة الرسمي' : 'Cairo Time'}</small>
                  </div>
                  <div className="a4-meta-card">
                    <span className="meta-label">{ar ? 'بيانات العميل' : 'Customer Info'}</span>
                    <b className="meta-value">{invoice.customer}</b>
                    <small className="meta-sub">{invoice.customer.includes('عميل نقدي') ? (ar ? 'عميل كاشير مباشر' : 'Direct POS') : (ar ? 'عميل مسجل' : 'Registered')}</small>
                  </div>
                  <div className="a4-meta-card">
                    <span className="meta-label">{ar ? 'طريقة الدفع' : 'Payment Method'}</span>
                    <b className="meta-value">{invoice.payment}</b>
                    {invoice.paymentRef && <small className="meta-sub">{ar ? 'المرجع:' : 'Ref:'} {invoice.paymentRef}</small>}
                  </div>
                </section>

                {/* Items Table */}
                <section className="a4-table-container">
                  <table className="a4-items-table">
                    <thead>
                      <tr>
                        <th style={{ width: '4%' }}>#</th>
                        <th style={{ width: '46%' }}>{ar ? 'الصنف والوصف' : 'Item & Description'}</th>
                        <th style={{ width: '10%' }}>{ar ? 'الكمية' : 'Qty'}</th>
                        <th style={{ width: '12%' }}>{ar ? 'الوحدة' : 'Unit'}</th>
                        <th style={{ width: '14%' }}>{ar ? 'سعر الوحدة' : 'Unit Price'}</th>
                        <th style={{ width: '14%' }}>{ar ? 'الإجمالي' : 'Total'}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {invoice.items.map((item, index) => (
                        <tr key={index}>
                          <td className="col-idx">{index + 1}</td>
                          <td className="col-desc">
                            <span className="item-name">{item.name}</span>
                            <div className="item-sub">
                              <span className="sku-tag">{item.sku}</span>
                              {item.discount > 0 && <span className="discount-tag">{ar ? 'خصم:' : 'Discount:'} {money(item.discount)} {ar ? 'ج.م' : 'EGP'}</span>}
                            </div>
                            {item.bundleComponents && item.bundleComponents.length > 0 && (
                              <div className="bundle-contents">
                                <small>
                                  <b>{ar ? 'عناصر العرض:' : 'Bundle contents:'}</b>{' '}
                                  {item.bundleComponents.map(c => `${c.name} × ${c.quantity}`).join(' · ')}
                                </small>
                              </div>
                            )}
                            {item.deviceDetails && (
                              <div style={{marginTop:3,fontSize:'11px',color:'#0369a1',display:'flex',gap:6,flexWrap:'wrap'}}>
                                {item.deviceDetails.storageGb && <span><b>{ar?'المساحة:':'Storage:'}</b> {item.deviceDetails.storageGb}GB</span>}
                                {item.deviceDetails.condition && <span><b>{ar?'الحالة:':'Condition:'}</b> {item.deviceDetails.condition==='NEW'?(ar?'جديد':'NEW'):(ar?'كسر زيرو':'USED')}</span>}
                                {item.deviceDetails.color && <span><b>{ar?'اللون:':'Color:'}</b> {item.deviceDetails.color}</span>}
                                {item.deviceDetails.batteryHealth && <span><b>{ar?'البطارية:':'Battery:'}</b> {item.deviceDetails.batteryHealth}%</span>}
                                {item.deviceDetails.warrantyMonths ? <span><b>{ar?'ضمان:':'Warranty:'}</b> {item.deviceDetails.warrantyMonths} {ar?'شهر':'M'}</span> : null}
                                {(item.deviceScan || item.deviceDetails.imei1 || item.deviceDetails.serial) && (
                                  <span style={{fontFamily:'monospace',background:'rgba(2,132,199,0.1)',padding:'1px 5px',borderRadius:3,color:'#0c4a6e',fontWeight:700}}>
                                    IMEI/SN: {item.deviceScan || item.deviceDetails.imei1 || item.deviceDetails.serial}
                                  </span>
                                )}
                              </div>
                            )}
                          </td>
                          <td className="col-qty">{item.quantity}</td>
                          <td className="col-unit">{item.unit || (ar ? 'قطعة' : 'Pcs')}</td>
                          <td className="col-price">{money(item.unitPrice)} {ar ? 'ج.م' : 'EGP'}</td>
                          <td className="col-total">{money(item.total)} {ar ? 'ج.م' : 'EGP'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </section>

                {/* Financial Summary & Footer Info */}
                <section className="a4-summary-section">
                  <div className="a4-notes-box">
                    <div className="a4-notes-content">
                      {invoice.note ? (
                        <p className="invoice-note"><b>{ar ? 'ملاحظات: ' : 'Notes: '}</b>{invoice.note}</p>
                      ) : (
                        <p className="invoice-policy">
                          {ar
                            ? '• البضاعة المباعة ترد وتستبدل خلال 14 يوماً وفقاً لأحكام حماية المستهلك مع إحضار أصل الفاتورة.'
                            : '• Goods sold may be returned or exchanged within 14 days with original receipt.'}
                        </p>
                      )}
                      <div className="a4-stamp-box">
                        <span>{ar ? 'ختم واعتماد المنشأة' : 'Authorized Stamp & Signature'}</span>
                        <div className="stamp-placeholder" />
                      </div>
                    </div>
                  </div>

                  <div className="a4-totals-box">
                    <div className="totals-row">
                      <span>{ar ? 'المجموع قبل الخصم:' : 'Subtotal:'}</span>
                      <b>{money(invoice.subtotal)} {ar ? 'ج.م' : 'EGP'}</b>
                    </div>
                    {invoice.discount > 0 && (
                      <div className="totals-row discount-row">
                        <span>{ar ? 'إجمالي الخصم:' : 'Discount:'}</span>
                        <b>-{money(invoice.discount)} {ar ? 'ج.م' : 'EGP'}</b>
                      </div>
                    )}
                    <div className="totals-row">
                      <span>{ar ? 'ضريبة القيمة المضافة:' : 'VAT:'}</span>
                      <b>{money(invoice.vat)} {ar ? 'ج.م' : 'EGP'}</b>
                    </div>
                    {Boolean(invoice.tip && invoice.tip > 0) && (
                      <div className="totals-row">
                        <span>{ar ? 'الإكرامية:' : 'Tip:'}</span>
                        <b>{money(invoice.tip)} {ar ? 'ج.م' : 'EGP'}</b>
                      </div>
                    )}
                    {Boolean(invoice.shipping && invoice.shipping > 0) && (
                      <div className="totals-row">
                        <span>{ar ? 'مصاريف التوصيل:' : 'Delivery:'}</span>
                        <b>{money(Number(invoice.shipping || 0))} {ar ? 'ج.م' : 'EGP'}</b>
                      </div>
                    )}
                    <div className="totals-row grand-total-row">
                      <span>{ar ? 'صافي الفاتورة الإجمالي:' : 'Grand Total:'}</span>
                      <b>{money(invoice.total)} {ar ? 'ج.م' : 'EGP'}</b>
                    </div>
                  </div>
                </section>

                {/* Bottom Footer */}
                <footer className="a4-footer">
                  <p>{invoice.footer || (ar ? 'شكراً لتعاملكم معنا' : 'Thank you for your business')}</p>
                  <small>{ar ? 'تم إنشاء الفاتورة من نظام المبيعات' : 'Generated by the sales system'}</small>
                </footer>
              </article>
            ) : (
              /* 80mm Thermal Receipt Layout */
              <article className="invoice-document thermal-document" dir={ar ? 'rtl' : 'ltr'}>
                <header className="thermal-header">
                  {invoice.logoUrl && (
                    <img
                      src={invoice.logoUrl}
                      alt={invoice.company}
                      style={{ maxHeight: 42, maxWidth: 120, objectFit: 'contain', margin: '0 auto 4px', display: 'block' }}
                      onError={event => { event.currentTarget.style.display = 'none'; }}
                    />
                  )}
                  <h2 className="thermal-company">{invoice.company}</h2>
                  <div className="thermal-sub">{ar ? 'فاتورة بيع إلكترونية' : 'Sales Receipt'}</div>
                  <div className="thermal-branch">{invoice.branch}</div>
                  {invoice.taxNumber && <div className="thermal-branch">{ar ? 'ضريبي:' : 'VAT:'} {invoice.taxNumber}</div>}
                  {invoice.companyPhone && <div className="thermal-branch">{invoice.companyPhone}</div>}
                </header>

                <div className="thermal-dashed" />

                <div className="thermal-meta">
                  <div className="thermal-meta-row">
                    <span>{ar ? 'الفاتورة:' : 'Inv:'}</span>
                    <b className="thermal-id-badge" title={invoice.id}>{displayId}</b>
                  </div>
                  <div className="thermal-meta-row">
                    <span>{ar ? 'التاريخ:' : 'Date:'}</span>
                    <span>{new Date(invoice.date).toLocaleString(ar ? 'ar-EG' : 'en-GB')}</span>
                  </div>
                  <div className="thermal-meta-row">
                    <span>{ar ? 'العميل:' : 'Customer:'}</span>
                    <span>{invoice.customer}</span>
                  </div>
                  <div className="thermal-meta-row">
                    <span>{ar ? 'الدفع:' : 'Payment:'}</span>
                    <span>{invoice.payment}</span>
                  </div>
                </div>

                <div className="thermal-dashed" />

                <table className="thermal-table">
                  <thead>
                    <tr>
                      <th style={{ textAlign: 'start', width: '45%' }}>{ar ? 'الصنف' : 'Item'}</th>
                      <th style={{ textAlign: 'center', width: '15%' }}>{ar ? 'الكمية' : 'Qty'}</th>
                      <th style={{ textAlign: 'center', width: '20%' }}>{ar ? 'السعر' : 'Price'}</th>
                      <th style={{ textAlign: 'end', width: '20%' }}>{ar ? 'الإجمالي' : 'Total'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {invoice.items.map((it, idx) => (
                      <tr key={idx}>
                        <td style={{ textAlign: 'start' }}>
                          <div className="thermal-item-name">{it.name}</div>
                          {it.sku && <small className="thermal-item-sku">{it.sku}</small>}
                          {it.deviceDetails && (
                            <div style={{ fontSize: '10px', color: '#334155', marginTop: 2 }}>
                              {[
                                it.deviceDetails.storageGb ? `${it.deviceDetails.storageGb}GB` : null,
                                it.deviceDetails.color,
                                it.deviceDetails.condition === 'NEW' ? (ar ? 'جديد' : 'NEW') : (ar ? 'مستعمل' : 'USED'),
                                it.deviceDetails.batteryHealth ? `🔋${it.deviceDetails.batteryHealth}%` : null,
                                (it.deviceScan || it.deviceDetails.imei1 || it.deviceDetails.serial) ? `SN:${it.deviceScan || it.deviceDetails.imei1 || it.deviceDetails.serial}` : null
                              ].filter(Boolean).join(' | ')}
                            </div>
                          )}
                        </td>
                        <td style={{ textAlign: 'center' }}>{it.quantity}</td>
                        <td style={{ textAlign: 'center' }}>{money(it.unitPrice)}</td>
                        <td style={{ textAlign: 'end', fontWeight: 800 }}>{money(it.total)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                <div className="thermal-dashed" />

                <div className="thermal-totals">
                  <div className="thermal-row">
                    <span>{ar ? 'المجموع:' : 'Subtotal:'}</span>
                    <span>{money(invoice.subtotal)} {ar ? 'ج.م' : 'EGP'}</span>
                  </div>
                  {invoice.discount > 0 && (
                    <div className="thermal-row">
                      <span>{ar ? 'الخصم:' : 'Discount:'}</span>
                      <span>-{money(invoice.discount)} {ar ? 'ج.م' : 'EGP'}</span>
                    </div>
                  )}
                  <div className="thermal-row">
                    <span>{ar ? 'ضريبة القيمة المضافة:' : 'VAT:'}</span>
                    <span>{money(invoice.vat)} {ar ? 'ج.م' : 'EGP'}</span>
                  </div>
                  {Boolean(invoice.tip && invoice.tip > 0) && (
                    <div className="thermal-row">
                      <span>{ar ? 'إكرامية:' : 'Tip:'}</span>
                      <span>{money(invoice.tip)} {ar ? 'ج.م' : 'EGP'}</span>
                    </div>
                  )}
                  {Boolean(invoice.shipping && invoice.shipping > 0) && (
                    <div className="thermal-row">
                      <span>{ar ? 'توصيل:' : 'Delivery:'}</span>
                      <span>{money(Number(invoice.shipping || 0))} {ar ? 'ج.م' : 'EGP'}</span>
                    </div>
                  )}
                  <div className="thermal-row thermal-grand-row">
                    <span>{ar ? 'الإجمالي النهائي:' : 'Total:'}</span>
                    <b>{money(invoice.total)} {ar ? 'ج.م' : 'EGP'}</b>
                  </div>
                </div>

                <div className="thermal-dashed" />

                <div className="thermal-qr-box">
                  <QRCodeSVG value={qrPayload} size={82} level="M" />
                  <small>{ar ? 'مسح الفاتورة الإلكترونية' : 'Scan e-Receipt'}</small>
                </div>

                <footer className="thermal-footer">
                  <p>{invoice.footer || (ar ? 'شكراً لزيارتكم' : 'Thank you for your visit')}</p>
                </footer>
              </article>
            )}
          </div>
        )}
      </div>
    </div>
  );
  return onClose && typeof document !== 'undefined' ? createPortal(modalNode, document.body) : modalNode;
}
