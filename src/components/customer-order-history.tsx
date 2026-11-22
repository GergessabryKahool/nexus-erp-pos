'use client';

import { useId, useState, type FormEvent } from 'react';
import styles from './customer-order-history.module.css';

export type CustomerOrder = {
  id: string;
  sale_number: string;
  completed_at: string | null;
  branch_name: string;
  total: number | string;
  items: Array<{ name: string; quantity: number | string; unit: string }>;
  reviewed: boolean;
};

type ReviewDraft = { rating: string; comment: string };
type Props = {
  orders: CustomerOrder[];
  eligibleReviews: Array<{ id: string }>;
  busy: boolean;
  onReview: (event: FormEvent, body: unknown) => void;
};

const cash = (value: number | string) => Number(value).toLocaleString('ar-EG', { style: 'currency', currency: 'EGP' });
const searchText = (value: string) => value.normalize('NFKC').toLocaleLowerCase('ar-EG').replace(/[\u0660-\u0669\u06f0-\u06f9]/g, digit => String(digit.charCodeAt(0) & 15));

function localDay(timestamp: string | null) {
  if (!timestamp) return '';
  const value = new Date(timestamp);
  if (Number.isNaN(value.getTime())) return '';
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;
}

export default function CustomerOrderHistory({ orders, eligibleReviews, busy, onReview }: Props) {
  const id = useId();
  const [query, setQuery] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [drafts, setDrafts] = useState<Record<string, ReviewDraft>>({});
  const invalidRange = Boolean(from && to && from > to);
  const filtered = orders.filter(order => {
    if (invalidRange) return false;
    const day = localDay(order.completed_at);
    if ((from || to) && !day) return false;
    if ((from && day < from) || (to && day > to)) return false;
    const needle = searchText(query.trim());
    return !needle || searchText([order.sale_number, order.branch_name, ...order.items.map(item => item.name)].join(' ')).includes(needle);
  });
  const eligible = new Set(eligibleReviews.map(order => order.id));
  // The server's eligible list contains only its latest 30 matches, while history
  // contains 50. Absence from that list does not by itself deny a recent review.
  const reviewCutoff = Date.now() - 180 * 24 * 60 * 60 * 1000;
  const canReview = (order: CustomerOrder) => eligible.has(order.id) || Boolean(order.completed_at && new Date(order.completed_at).getTime() > reviewCutoff);
  const hasFilters = Boolean(query || from || to);
  const clear = () => { setQuery(''); setFrom(''); setTo(''); };

  return <section className={`card operations-form ${styles.history}`} aria-labelledby={`${id}-heading`}>
    <h2 id={`${id}-heading`}>طلباتي وفواتيري</h2>
    <p id={`${id}-scope`}>البحث ضمن آخر 50 فاتورة مكتملة المتاحة في حسابك. التواريخ بتوقيت جهازك وتشمل يوم البداية والنهاية.</p>
    {orders.length > 0 ? <>
      <form className={styles.filters} role="search" aria-label="البحث في مشترياتي" aria-describedby={`${id}-scope`} onSubmit={event => event.preventDefault()}>
        <label className={`field ${styles.search}`}><span>رقم الفاتورة أو الفرع أو الصنف</span><input type="search" autoComplete="off" value={query} onChange={event => setQuery(event.target.value)} /></label>
        <label className="field"><span>من تاريخ</span><input type="date" value={from} aria-invalid={invalidRange} aria-describedby={invalidRange ? `${id}-range-error` : undefined} onChange={event => setFrom(event.target.value)} /></label>
        <label className="field"><span>إلى تاريخ</span><input type="date" value={to} aria-invalid={invalidRange} aria-describedby={invalidRange ? `${id}-range-error` : undefined} onChange={event => setTo(event.target.value)} /></label>
        <button type="button" disabled={!hasFilters} onClick={clear}>مسح الفلاتر</button>
      </form>
      {invalidRange ? <p id={`${id}-range-error`} className="server-error" role="alert">تاريخ البداية يجب أن يسبق تاريخ النهاية أو يساويه.</p> : <p role="status" aria-live="polite">عرض {filtered.length.toLocaleString('ar-EG')} من {orders.length.toLocaleString('ar-EG')} فاتورة متاحة.</p>}
      {filtered.length > 0 ? <div className={`table-wrap ${styles.tableWrap}`}><table className={styles.orders} role="table">
        <caption className="sr-only">الفواتير المطابقة للبحث والتواريخ المحددة</caption>
        <thead role="rowgroup"><tr role="row">{['الفاتورة', 'التاريخ', 'الفرع', 'الإجمالي', 'الأصناف', 'التقييم', 'الإيصال'].map(title => <th role="columnheader" scope="col" key={title}>{title}</th>)}</tr></thead>
        <tbody role="rowgroup">{filtered.map(order => <tr key={order.id} role="row">
          <td role="cell"><span className={styles.mobileLabel} aria-hidden="true">الفاتورة</span><strong>{order.sale_number}</strong></td>
          <td role="cell"><span className={styles.mobileLabel} aria-hidden="true">التاريخ</span>{order.completed_at ? <time dateTime={order.completed_at}>{new Date(order.completed_at).toLocaleString('ar-EG', { dateStyle: 'medium', timeStyle: 'short' })}</time> : '—'}</td>
          <td role="cell"><span className={styles.mobileLabel} aria-hidden="true">الفرع</span>{order.branch_name}</td>
          <td role="cell"><span className={styles.mobileLabel} aria-hidden="true">الإجمالي</span><strong>{cash(order.total)}</strong></td>
          <td role="cell" className={styles.fullWidth}><span className={styles.mobileLabel} aria-hidden="true">الأصناف</span>{order.items.map((item, index) => <div key={index}>{item.name} · {item.quantity} {item.unit}</div>)}</td>
          <td role="cell" className={styles.fullWidth}><span className={styles.mobileLabel} aria-hidden="true">التقييم</span>{order.reviewed ? 'تم إرسال التقييم' : canReview(order) ? <details>
            <summary>قيّم الفاتورة {order.sale_number}</summary>
            <form className={styles.review} onSubmit={event => onReview(event, { action: 'review', saleId: order.id, rating: drafts[order.id]?.rating || '5', comment: drafts[order.id]?.comment || '' })}>
              <label className="field"><span>التقييم بالنجوم</span><select disabled={busy} value={drafts[order.id]?.rating || '5'} onChange={event => setDrafts(old => ({ ...old, [order.id]: { ...old[order.id], rating: event.target.value } }))}>{[5, 4, 3, 2, 1].map(value => <option key={value} value={value}>{value} نجوم</option>)}</select></label>
              <label className="field"><span>ملاحظتك (اختياري)</span><textarea disabled={busy} maxLength={1200} value={drafts[order.id]?.comment || ''} onChange={event => setDrafts(old => ({ ...old, [order.id]: { ...old[order.id], comment: event.target.value } }))} /></label>
              <button disabled={busy}>{busy ? 'جارٍ الحفظ…' : 'إرسال للمراجعة'}</button>
            </form>
          </details> : 'غير متاح للتقييم حاليًا'}</td>
          <td role="cell" className={styles.fullWidth}><a className={styles.receipt} href={`/customer/receipt/${order.id}`} aria-label={`عرض أو طباعة إيصال الفاتورة ${order.sale_number}`}>عرض / طباعة الإيصال</a></td>
        </tr>)}</tbody>
      </table></div> : !invalidRange && <p>لا توجد فواتير تطابق البحث والتواريخ. جرّب تغيير الفلاتر أو مسحها.</p>}
    </> : <p>ستظهر مشترياتك هنا بعد تسجيل رقم هاتفك عند الشراء.</p>}
  </section>;
}
