'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Barcode from 'react-barcode';
import { QRCodeSVG } from 'qrcode.react';
import { serverApi } from '@/lib/client-api';
import { ServerResourcePage } from '@/components/server-workspace';

type Bootstrap = { branches: { id: string; name: string }[]; products: { id: string; name: string; sku: string }[]; selectedBranchId?: string | null; actor?: { id: string; branchId?: string | null } };
type Batch = { id: string; product: { name: string; code: string; price: string | null }; count: number; format: string };

export default function ServerLabels({ lang, bootstrap }: { lang: 'ar' | 'en'; bootstrap: Bootstrap }) {
  const ar = lang === 'ar';
  const [productId, setProduct] = useState(bootstrap.products[0]?.id || '');
  const [count, setCount] = useState(1);
  const [format, setFormat] = useState('CODE128');
  const [batch, setBatch] = useState<Batch | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!bootstrap.products.some(product => product.id === productId)) {
      setProduct(bootstrap.products[0]?.id || '');
      setBatch(null);
    }
  }, [bootstrap.products, productId]);

  async function prepare(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true); setError(''); setBatch(null);
    try {
      const branchId = bootstrap.selectedBranchId || bootstrap.actor?.branchId || bootstrap.branches[0]?.id;
      setBatch(await serverApi<Batch>('/api/labels', { method: 'POST', body: JSON.stringify({ productId, branchId, count, format }) }));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : (ar ? 'تعذر تجهيز الملصقات. أعد المحاولة.' : 'Could not prepare labels. Please retry.'));
    } finally { setBusy(false); }
  }

  return <div className="page">
    <h1>{ar ? 'تجهيز وطباعة الملصقات' : 'Prepare and print labels'}</h1>
    <p>{ar ? 'اختر الصنف والعدد، ثم جهّز معاينة الملصقات قبل الطباعة. تغيير الاختيارات يلغي المعاينة السابقة.' : 'Choose the product and quantity, then prepare a preview before printing. Changing these choices clears the previous preview.'}</p>
    {error && <p className="server-error" role="alert">{error}</p>}
    {!bootstrap.products.length && <p className="server-warning" role="status">{ar ? 'لا توجد أصناف متاحة. أضف صنفًا أو راجع الفرع المحدد قبل تجهيز الملصقات.' : 'No products are available. Add a product or check the selected branch before preparing labels.'}</p>}
    <form className="card server-record-form" onSubmit={prepare} onChange={() => setBatch(null)} aria-busy={busy}>
      <fieldset disabled={busy} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
        <legend className="sr-only">{ar ? 'اختيارات الملصقات' : 'Label options'}</legend>
        <div className="form-grid">
          <label className="field"><span>{ar ? 'المنتج' : 'Product'}</span><select required value={productId} onChange={event => setProduct(event.target.value)}>{bootstrap.products.map(product => <option key={product.id} value={product.id}>{product.sku} — {product.name}</option>)}</select></label>
          <label className="field"><span>{ar ? 'عدد الملصقات' : 'Number of labels'}</span><input type="number" required min="1" max="500" step="1" value={count} onChange={event => setCount(Number(event.target.value))}/></label>
          <label className="field"><span>{ar ? 'التنسيق' : 'Format'}</span><select value={format} onChange={event => setFormat(event.target.value)}><option>CODE128</option><option>QR</option></select></label>
        </div>
      </fieldset>
      <div className="page-actions"><button type="submit" className="primary" disabled={busy || !productId}>{busy ? (ar ? 'جارٍ تجهيز الملصقات…' : 'Preparing labels…') : (ar ? 'تجهيز المعاينة' : 'Prepare preview')}</button>{batch && <button type="button" disabled={busy} onClick={() => window.print()}>{ar ? 'طباعة المعاينة الجاهزة' : 'Print prepared preview'}</button>}</div>
    </form>
    {batch && <>
      <p role="status">{ar ? 'المعاينة الجاهزة:' : 'Prepared preview:'} {batch.product.name} · {batch.count} {ar ? 'ملصق' : 'labels'}</p>
      <div className="label-print">{Array.from({ length: batch.count }, (_, index) => <article key={index} className="prepared-label"><strong>{batch.product.name}</strong>{batch.format === 'QR' ? <QRCodeSVG value={batch.product.code} size={90}/> : <Barcode value={batch.product.code} format="CODE128" width={1.2} height={40} fontSize={12} margin={4}/ >}{batch.product.price !== null && <span>{Number(batch.product.price).toFixed(2)} EGP</span>}</article>)}</div>
    </>}
    <ServerResourcePage key={batch?.id || 'history'} resource="label-batches" lang={lang}/>
  </div>;
}