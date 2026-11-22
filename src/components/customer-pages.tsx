'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { useParams, usePathname, useRouter } from 'next/navigation';
import { ServerApiError, serverApi } from '@/lib/client-api';
import { requestId } from '@/lib/client-request-id';
import CustomerOrderHistory from '@/components/customer-order-history';
import { ReservationConfirmation } from '@/components/reservation-confirmation';

type Row = Record<string, any>;
const localDate = (value: string) => new Date(value).toLocaleString('ar-EG', { dateStyle: 'medium', timeStyle: 'short' });
const cash = (value: unknown) => Number(value || 0).toLocaleString('ar-EG', { style: 'currency', currency: 'EGP' });
const failureMessage = (cause: unknown, fallback: string) => cause instanceof Error && !(cause instanceof TypeError) && !(cause instanceof ServerApiError && cause.status >= 500) ? cause.message : fallback;
const orderLabels: Record<string, string> = {
  DRAFT: 'استلمنا طلبك', CONFIRMED: 'تم تأكيد الطلب', PREPARED: 'الطلب جاهز',
  ASSIGNED: 'تم إسناد الطلب للمندوب', OUT_FOR_DELIVERY: 'خرج للتوصيل',
  DELIVERED: 'تم التسليم', RETURN_PENDING: 'طلب الإرجاع قيد المراجعة',
  RETURNED: 'تم إنهاء الإرجاع', CANCELLED: 'أُلغي الطلب'
};

function Page({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [theme, setTheme] = useState<'light'|'dark'>('dark');
  useEffect(() => {
    const t = (document.documentElement.dataset.theme as 'light'|'dark') || (localStorage.getItem('nexus-theme') as 'light'|'dark') || 'dark';
    setTheme(t);
    document.documentElement.dataset.theme = t;
  }, []);
  const toggleTheme = () => {
    const next = theme === 'light' ? 'dark' : 'light';
    setTheme(next);
    document.documentElement.dataset.theme = next;
    localStorage.setItem('nexus-theme', next);
  };

  return (
    <main className="page customer-portal" dir="rtl">
      <nav className="toolbar" aria-label="تنقل العملاء">
        <a href="/customer" aria-current={pathname === '/customer' ? 'page' : undefined}>حسابي</a>
        <a href="/book" aria-current={pathname === '/book' ? 'page' : undefined}>احجز طاولة</a>
        <a href="/reviews" aria-current={pathname === '/reviews' ? 'page' : undefined}>آراء العملاء</a>
        <a href="/customer/login" aria-current={pathname === '/customer/login' ? 'page' : undefined}>دخول العملاء</a>
        <button
          type="button"
          onClick={toggleTheme}
          style={{ cursor: 'pointer', marginInlineStart: 'auto' }}
          title={theme === 'dark' ? 'التحويل للوضع الفاتح' : 'التحويل للوضع الداكن'}
        >
          {theme === 'dark' ? '☀️ وضع فاتح' : '🌙 وضع داكن'}
        </button>
      </nav>
      {children}
    </main>
  );
}

export function CustomerLoginPage() {
  const router = useRouter();
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [requested, setRequested] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [deliveryConfigured, setDeliveryConfigured] = useState<boolean|null>(null);
  const codeInput = useRef<HTMLInputElement>(null);
  useEffect(() => { if (requested) codeInput.current?.focus(); }, [requested]);
  useEffect(() => {
    let alive = true;
    serverApi<{messageDeliveryConfigured:boolean}>('/api/customer/auth')
      .then(data => { if(alive) setDeliveryConfigured(data.messageDeliveryConfigured); })
      .catch(() => { if(alive) { setDeliveryConfigured(false); setError('تعذر التحقق من خدمة الرسائل. أعد تحميل الصفحة.'); } });
    return () => { alive=false; };
  }, []);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if(busy || (!requested && !deliveryConfigured)) return;
    setBusy(true); setError(''); setMessage('');
    try {
      await serverApi('/api/customer/auth', { method: 'POST', body: JSON.stringify(requested ? { action: 'verify', phone, code } : { action: 'request', phone }) });
      if (requested) router.replace('/customer');
      else { setRequested(true); setMessage('إذا كان الرقم مرتبطًا بمشترياتك، فسيصلك رمز تحقق صالح لعشر دقائق.'); }
    } catch (cause) { setError(failureMessage(cause, 'تعذر الاتصال بخدمة الدخول. تحقق من اتصالك ثم أعد المحاولة.')); }
    finally { setBusy(false); }
  }
  return <Page>
    <header className="page-title"><div><span className="eyebrow">حساب العميل</span><h1>ادخل إلى حسابك</h1><p>تابع مشترياتك ونقاطك وحجوزاتك بأمان باستخدام رقم هاتفك.</p></div></header>
    <form className="card operations-form" onSubmit={submit} aria-busy={busy}>
      {deliveryConfigured === null && <p role="status">جارٍ التحقق من إتاحة رسائل الدخول…</p>}
      {deliveryConfigured === false && <p className="server-error" role="status">خدمة رسائل الدخول غير متاحة حاليًا. تواصل مع الفرع للمساعدة أو أعد تحميل الصفحة للمحاولة مجددًا.</p>}
      <p>نرسل رمزًا لمرة واحدة إلى هاتفك. لا نكشف ما إذا كان الرقم مسجلًا.</p>
      <label className="field"><span>رقم الهاتف بصيغة دولية</span><input required autoComplete="tel" name="phone" type="tel" inputMode="tel" dir="ltr" readOnly={requested} disabled={busy} placeholder="+201001234567" value={phone} onChange={event => setPhone(event.target.value)} /></label>
      {requested && <label className="field"><span>رمز التحقق — 6 أرقام</span><input ref={codeInput} required autoComplete="one-time-code" name="code" inputMode="numeric" dir="ltr" pattern="[0-9]{6}" maxLength={6} disabled={busy} value={code} onChange={event => setCode(event.target.value)} /></label>}
      {error && <p className="server-error" role="alert">{error}</p>}
      {message && <p className="server-success" role="status">{message}</p>}
      <div className="page-actions"><button className="primary" disabled={busy || (!requested && deliveryConfigured !== true)}>{busy ? requested ? 'جارٍ التحقق…' : 'جارٍ الإرسال…' : requested ? 'تحقق وافتح الحساب' : 'إرسال رمز الدخول'}</button>{requested && <button type="button" disabled={busy} onClick={() => { setRequested(false); setCode(''); setMessage(''); setError(''); }}>تغيير الرقم / طلب رمز جديد</button>}</div>
    </form>
  </Page>;
}

export function CustomerAccountPage() {
  const router = useRouter();
  const [data, setData] = useState<Row|null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [authRequired, setAuthRequired] = useState(false);
  const [notice, setNotice] = useState('');
  const [accountLoading, setAccountLoading] = useState(true);
  const [giftCode, setGiftCode] = useState('');
  const load = useCallback(async () => {
    setAccountLoading(true);setError('');
    try { setData(await serverApi<Row>('/api/customer/account')); setError(''); setAuthRequired(false); }
    catch (cause) { const unauthorized=cause instanceof ServerApiError&&cause.status===401;setAuthRequired(unauthorized);if(unauthorized)setData(null);setError(failureMessage(cause,'تعذر تحميل الحساب. تحقق من اتصالك ثم أعد المحاولة.')); }
    finally{setAccountLoading(false);}
  }, []);
  useEffect(() => { void load(); }, [load]);
  async function submit(event: FormEvent, body: unknown) {
    event.preventDefault();if(busy)return;setBusy(true);setError('');setNotice('');
    try { await serverApi('/api/customer/account', { method: 'POST', body: JSON.stringify(body) }); setGiftCode(''); setNotice('تم حفظ طلبك بنجاح.');await load(); }
    catch (cause) { setError(failureMessage(cause,'تعذر حفظ الطلب. تحقق من اتصالك ثم أعد المحاولة.')); }
    finally { setBusy(false); }
  }
  async function logout() {
    setBusy(true);
    try { await serverApi('/api/customer/auth', { method: 'POST', body: JSON.stringify({ action: 'logout' }) }); setData(null);router.replace('/customer/login'); }
    catch (cause) { setError(failureMessage(cause,'تعذر تسجيل الخروج. تحقق من اتصالك ثم أعد المحاولة.')); }
    finally { setBusy(false); }
  }
  if (error && !data) return <Page><div className="card"><h1>{authRequired ? 'تسجيل الدخول مطلوب' : 'تعذر تحميل حسابك'}</h1><p role="alert">{error}</p>{authRequired ? <a className="primary" href="/customer/login">الدخول إلى الحساب</a> : <button type="button" className="primary" disabled={accountLoading} onClick={() => void load()}>إعادة المحاولة</button>}</div></Page>;
  if (!data) return <Page><div className="card" role="status">جارٍ تحميل حسابك…</div></Page>;
  return <Page><header className="page-title"><div><span className="eyebrow">مساحة العميل</span><h1>أهلًا بك</h1><p dir="ltr">{data.phone}</p></div><button disabled={busy} onClick={() => void logout()}>تسجيل الخروج</button></header>
    {error&&<p className="server-error" role="alert">{error}</p>}
    {notice&&<p className="server-success" role="status">{notice}</p>}
    <CustomerOrderHistory orders={data.orders} eligibleReviews={data.eligibleReviews} busy={busy} onReview={(event, body) => void submit(event, body)} />
    <div className="customer-card-grid"><section className="card operations-form"><h2>نقاط الولاء</h2>{data.points.length?data.points.map((account:Row)=><article key={account.branch_name}><b>{account.branch_name}: {account.balance} نقطة</b><p>إجمالي المكتسب: {account.lifetime_earned}</p>{account.movements.map((move:Row,index:number)=><small key={`${move.createdAt}-${index}`}>{move.points>0?'+':''}{move.points} · {move.kind} · {localDate(move.createdAt)}</small>)}</article>):<p>لا توجد أرصدة نقاط مرتبطة برقمك حتى الآن.</p>}{data.coupons.length>0&&<><h3>مكافآتي</h3>{data.coupons.map((coupon:Row)=><p key={coupon.id}>{coupon.reward_name} · {coupon.status==='AVAILABLE'?'متاحة':'مستخدمة'} · {cash(coupon.amount)}</p>)}</>}</section>
      <section className="card operations-form"><h2>بطاقات الهدايا</h2>{data.giftCards.map((card:Row)=><article key={card.id}><b>{card.masked_code} · {cash(card.balance)}</b><small>{card.branch_name}{card.expires_on?` · تنتهي ${card.expires_on}`:''}</small></article>)}<form onSubmit={event=>void submit(event,{action:'link-gift-card',code:giftCode})}><label className="field"><span>ربط بطاقة هدية بكودها</span><input autoComplete="off" maxLength={100} value={giftCode} onChange={event=>setGiftCode(event.target.value)}/></label><button disabled={busy||!giftCode}>إضافة بطاقتي</button></form></section></div>
    <section className="card operations-form"><h2>حجوزاتي</h2>{data.reservations.length?data.reservations.map((reservation:Row)=><article key={reservation.id}><b>{reservation.branch_name} · {reservation.status==='PENDING'?'بانتظار تأكيد الفرع':reservation.status==='CONFIRMED'?'تم التأكيد':reservation.status}</b><p>{localDate(reservation.reserved_at)} · {reservation.party_size} أشخاص</p></article>):<p>لا توجد حجوزات سابقة.</p>}<a href="/book">طلب حجز جديد</a></section>
    <section className="card operations-form"><h2>تقييماتي</h2>{data.reviews.length?data.reviews.map((review:Row)=><p key={review.sale_id}>{'★'.repeat(review.rating)} · فاتورة {review.sale_number} · {review.status==='PENDING'?'قيد مراجعة المتجر':review.status==='APPROVED'?'تم النشر':'لم يُنشر'}</p>):<p>بعد الشراء يمكنك إرسال تقييم من قائمة فواتيرك.</p>}</section>
  </Page>;
}

export function PublicReservationPage() {
  const [branches,setBranches]=useState<Row[]>([]);
  const [branchId,setBranchId]=useState('');
  const [name,setName]=useState('');
  const [phone,setPhone]=useState('');
  const [partySize,setPartySize]=useState('2');
  const [startsAt,setStartsAt]=useState('');
  const [token,setToken]=useState('');
  const [requestKey,setRequestKey]=useState('');
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [loadingBranches,setLoadingBranches]=useState(true);
  const [bookingNow,setBookingNow]=useState<number|null>(null);
  const [uncertain,setUncertain]=useState(false);
  const attempt=useRef<Row|null>(null);
  const loadBranches=useCallback(async()=>{
    setLoadingBranches(true);setError('');
    try {const result=await serverApi<{branches:Row[]}>('/api/public/reservations');setBranches(result.branches);setBranchId(current=>current||result.branches[0]?.id||'');}
    catch(cause){setError(cause instanceof Error?cause.message:'تعذر تحميل الفروع.');}
    finally{setLoadingBranches(false);}
  },[]);
  useEffect(()=>{setBookingNow(Date.now());void loadBranches();},[loadBranches]);
  const localInputDate=(timestamp:number)=>{const value=new Date(timestamp);return new Date(timestamp-value.getTimezoneOffset()*60_000).toISOString().slice(0,16);};
  async function submit(event:FormEvent) {
    event.preventDefault();if(busy)return;setBusy(true);setError('');
    try {
      const stableRequestKey=requestKey||requestId();
      setRequestKey(stableRequestKey);
      const payload=attempt.current||{branchId,name,phone,partySize:Number(partySize),startsAt:new Date(startsAt).toISOString(),requestKey:stableRequestKey};
      attempt.current=payload;
      const result=await serverApi<{token:string}>('/api/public/reservations',{method:'POST',body:JSON.stringify(payload)});
      setToken(result.token);
      setRequestKey('');attempt.current=null;setUncertain(false);
    } catch(cause) {
      if(cause instanceof ServerApiError&&cause.status>=400&&cause.status<500&&cause.status!==408){setRequestKey('');attempt.current=null;setUncertain(false);}
      else{setUncertain(true);}
      setError(cause instanceof Error?cause.message:'تعذر إرسال طلب الحجز.');
    }
    finally { setBusy(false); }
  }
  return <Page><header className="page-title"><div><span className="eyebrow">مطعمنا</span><h1>احجز طاولتك</h1><p>طلب الحجز يحتاج تأكيد الفرع. احتفظ برابط المتابعة الذي يظهر بعد الإرسال.</p></div></header>{token?<ReservationConfirmation key={token} token={token} />:<form className="card operations-form" onSubmit={submit} aria-busy={busy||loadingBranches}>
    {loadingBranches&&<p role="status">جارٍ تحميل الفروع المتاحة للحجز…</p>}
    {!loadingBranches&&!branches.length&&!error&&<p role="status">الحجز الإلكتروني غير متاح حاليًا. تواصل مع الفرع للاستفسار عن الموعد.</p>}
    {!loadingBranches&&!branches.length&&error&&<button type="button" onClick={()=>void loadBranches()}>إعادة تحميل الفروع</button>}
    <div className="form-grid"><label className="field"><span>الفرع</span><select required disabled={busy||uncertain||!branches.length} value={branchId} onChange={event=>setBranchId(event.target.value)}>{!branches.length&&<option value="">لا توجد فروع متاحة</option>}{branches.map(branch=><option key={branch.id} value={branch.id}>{branch.name}</option>)}</select></label><label className="field"><span>الاسم</span><input required autoComplete="name" disabled={busy||uncertain} maxLength={160} value={name} onChange={event=>setName(event.target.value)}/></label><label className="field"><span>الهاتف الدولي</span><input required autoComplete="tel" disabled={busy||uncertain} type="tel" inputMode="tel" dir="ltr" placeholder="+201001234567" value={phone} onChange={event=>setPhone(event.target.value)}/></label><label className="field"><span>عدد الأشخاص</span><input required disabled={busy||uncertain} type="number" inputMode="numeric" min="1" max="20" step="1" value={partySize} onChange={event=>setPartySize(event.target.value)}/></label><label className="field"><span>موعد الحجز — بتوقيت جهازك</span><input required disabled={busy||uncertain} aria-describedby="reservation-timing-help" type="datetime-local" min={bookingNow===null?undefined:localInputDate(bookingNow+60*60_000)} max={bookingNow===null?undefined:localInputDate(bookingNow+60*24*60*60_000)} value={startsAt} onChange={event=>setStartsAt(event.target.value)}/></label></div>
    <p id="reservation-timing-help">مدة الحجز ساعتان. اختر موعدًا بعد ساعة على الأقل وحتى 60 يومًا مقدمًا.</p>{error&&<p className="server-error" role="alert">{error}</p>}{uncertain&&<p role="status">لم نتمكن من التأكد من نتيجة الإرسال. اضغط إعادة المحاولة لإكمال نفس طلب الحجز دون تكراره، واحتفظ بهذه الصفحة مفتوحة.</p>}<button className="primary" disabled={busy||!branches.length}>{busy?'جارٍ الإرسال…':uncertain?'إعادة محاولة نفس الحجز':'إرسال طلب الحجز'}</button></form>}</Page>;
}

export function PublicStatusPage({ kind }: { kind: 'order'|'reservation' }) {
  const params=useParams<{token:string}>();
  const [data,setData]=useState<Row|null>(null);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState('');
  const [loading,setLoading]=useState(true);
  const [confirmCancel,setConfirmCancel]=useState(false);
  const [updatedAt,setUpdatedAt]=useState('');
  const loadingRequest=useRef(false);
  const load=useCallback(async()=>{
    if(loadingRequest.current)return;
    loadingRequest.current=true;setLoading(true);
    try { setData(await serverApi<Row>(`/api/public/${kind==='order'?'orders':'reservations'}/${params.token}`));setError('');setUpdatedAt(new Date().toLocaleTimeString('ar-EG',{hour:'2-digit',minute:'2-digit'})); }
    catch(cause){setError(failureMessage(cause,'تعذر تحميل الحالة. تحقق من اتصالك ثم أعد المحاولة.'));}
    finally{loadingRequest.current=false;setLoading(false);}
  },[kind,params.token]);
  useEffect(()=>{void load();const id=window.setInterval(()=>{if(!document.hidden)void load();},30_000);return()=>window.clearInterval(id);},[load]);
  async function cancel(){
    if(busy||loading)return;
    setBusy(true);setError('');setNotice('');
    try {await serverApi(`/api/public/reservations/${params.token}`,{method:'DELETE'});setNotice('تم إلغاء الحجز.');setConfirmCancel(false);await load();}
    catch(cause){setError(failureMessage(cause,'تعذر إلغاء الحجز. تحقق من الحالة قبل المحاولة مجددًا.'));}
    finally{setBusy(false);}
  }
  return <Page><header className="page-title"><div><span className="eyebrow">{kind==='order'?'متابعة الطلب':'متابعة الحجز'}</span><h1>{kind==='order'?'حالة طلبك':'حالة حجزك'}</h1><p>{updatedAt?`آخر تحديث ${updatedAt} · تتحدث الحالة كل 30 ثانية أثناء فتح الصفحة.`:'تظهر حالة المتابعة بعد تحميل البيانات.'}</p></div><button disabled={loading||busy} onClick={()=>void load()}>{loading?'جارٍ التحديث…':'تحديث الحالة'}</button></header>{loading&&!data&&<div className="card" role="status">جارٍ تحميل الحالة…</div>}{error&&<p className="server-error" role="alert">{error}{data&&' البيانات المعروضة هي آخر حالة تم تحميلها.'}</p>}{notice&&<p className="server-success" role="status">{notice}</p>}{data&&<section className="card operations-form" aria-busy={loading||busy}><h2>{data.orderNumber||data.branch_name}</h2>{kind==='order'?<><p className="customer-status-pill" role="status">{orderLabels[data.status]||data.status}</p><p>الفرع: {data.branchName}</p><p>نوع الاستلام: {data.deliveryMode==='PICKUP'?'استلام من الفرع':'توصيل'}</p><ol className="customer-status-list">{data.events.map((event:Row,index:number)=><li key={`${event.created_at}-${index}`}><b>{orderLabels[event.to_status]||event.to_status}</b><small>{localDate(event.created_at)}</small></li>)}</ol></>:<><p role="status">{data.status==='PENDING'?'طلبك بانتظار تأكيد الموظف':data.status==='CONFIRMED'?'تم تأكيد حجزك':data.status==='CANCELLED'?'أُلغي الحجز':data.status}</p><p>{localDate(data.reserved_at)} · {data.party_size} أشخاص</p><p>{data.branch_name}</p>{['PENDING','CONFIRMED'].includes(data.status)&&(confirmCancel?<div><p>هل تريد إلغاء هذا الحجز؟ لن يتم الإلغاء إلا بعد التأكيد.</p><div className="page-actions"><button disabled={busy||loading} onClick={()=>void cancel()}>{busy?'جارٍ الإلغاء…':'تأكيد إلغاء الحجز'}</button><button disabled={busy} onClick={()=>setConfirmCancel(false)}>الاحتفاظ بالحجز</button></div></div>:<button disabled={busy||loading} onClick={()=>setConfirmCancel(true)}>إلغاء الحجز</button>)}</>}</section>}</Page>;
}

export function CustomerReviewModerationPage() {
  const [rows,setRows]=useState<Row[]>([]);
  const [status,setStatus]=useState('PENDING');
  const [error,setError]=useState('');
  const [busy,setBusy]=useState('');
  const [loading,setLoading]=useState(true);
  const [notice,setNotice]=useState('');
  const [theme, setTheme] = useState<'light'|'dark'>('dark');

  useEffect(() => {
    const t = (document.documentElement.dataset.theme as 'light'|'dark') || (localStorage.getItem('nexus-theme') as 'light'|'dark') || 'dark';
    setTheme(t);
    document.documentElement.dataset.theme = t;
  }, []);

  const toggleTheme = () => {
    const next = theme === 'light' ? 'dark' : 'light';
    setTheme(next);
    document.documentElement.dataset.theme = next;
    localStorage.setItem('nexus-theme', next);
  };

  const load=useCallback(async()=>{
    setLoading(true);
    try{const result=await serverApi<{rows:Row[]}>(`/api/customer/reviews?status=${status}`);setRows(result.rows);setError('');}
    catch(cause){setError(failureMessage(cause,'تعذر تحميل التقييمات. تحقق من اتصالك ثم أعد المحاولة.'));setRows([]);}
    finally{setLoading(false);}
  },[status]);
  useEffect(()=>{void load();},[load]);
  async function decide(id:string,next:string){
    if(busy)return;setBusy(id);setError('');setNotice('');
    try{await serverApi('/api/customer/reviews',{method:'PATCH',body:JSON.stringify({id,status:next})});setNotice(next==='APPROVED'?'تمت الموافقة على التقييم ونشره.':'تم رفض نشر التقييم.');await load();}
    catch(cause){setError(cause instanceof Error?cause.message:'تعذر مراجعة التقييم.');}
    finally{setBusy('');}
  }

  const isAuthError = /401|403|صلاحية|تسجيل|دخول|unauthorized|forbidden/i.test(error);

  return <main className="page customer-portal" dir="rtl">
    <nav className="toolbar" aria-label="تنقل إدارة التقييمات">
      <a href="/">لوحة التحكم</a>
      <a href="/backend">الإدارة</a>
      <a href="/reviews">الآراء العامة</a>
      <button
        type="button"
        onClick={toggleTheme}
        style={{ cursor: 'pointer', marginInlineStart: 'auto' }}
        title={theme === 'dark' ? 'التحويل للوضع الفاتح' : 'التحويل للوضع الداكن'}
      >
        {theme === 'dark' ? '☀️ وضع فاتح' : '🌙 وضع داكن'}
      </button>
    </nav>
    <header className="page-title">
      <div>
        <span className="eyebrow">إدارة العملاء</span>
        <h1>مراجعة تقييمات العملاء</h1>
        <p>لا يظهر التقييم علنًا إلا بعد الموافقة.</p>
      </div>
      <select aria-label="تصفية التقييمات حسب الحالة" disabled={loading||Boolean(busy)} value={status} onChange={event=>{setStatus(event.target.value);setNotice('');}}>
        <option value="PENDING">بانتظار المراجعة</option>
        <option value="APPROVED">منشور</option>
        <option value="REJECTED">مرفوض</option>
        <option value="ALL">الكل</option>
      </select>
    </header>
    {error&&<div className="card" role="alert">
      <p className="server-error">{error}</p>
      <div className="page-actions" style={{ marginTop: 8 }}>
        <button disabled={loading||Boolean(busy)} onClick={()=>void load()}>إعادة المحاولة</button>
        {isAuthError && <a href="/login?next=%2Fmanage%2Fcustomer-reviews" className="primary" style={{ textDecoration: 'none', display: 'inline-flex', alignItems: 'center', padding: '8px 14px', borderRadius: 8 }}>تسجيل الدخول</a>}
      </div>
    </div>}
    {notice&&<p className="server-success" role="status">{notice}</p>}
    <section className="customer-card-grid" aria-busy={loading||Boolean(busy)}>
      {loading?<div className="card" role="status">جارٍ تحميل التقييمات…</div>:rows.map(row=><article className="card" key={row.id}><h2>{row.customer_name} · <span aria-label={`${row.rating} من 5 نجوم`}>{'★'.repeat(row.rating)}</span></h2><p>{row.branch_name} · الفاتورة {row.sale_number}</p><p>{row.comment||'لم يترك تعليقًا.'}</p><small>{localDate(row.created_at)}</small>{row.status==='PENDING'&&<div className="page-actions"><button className="primary" disabled={Boolean(busy)} onClick={()=>void decide(row.id,'APPROVED')}>{busy===row.id?'جارٍ الحفظ…':'موافقة ونشر'}</button><button disabled={Boolean(busy)} onClick={()=>void decide(row.id,'REJECTED')}>رفض</button></div>}</article>)}
      {!loading&&!rows.length&&!error&&<div className="card" role="status">لا توجد تقييمات في هذه القائمة.</div>}
    </section>
  </main>;
}

export function PublicReviewsPage() {
  const [reviews,setReviews]=useState<Row[]>([]);
  const [error,setError]=useState('');
  const [loading,setLoading]=useState(true);
  const load=useCallback(async()=>{
    setLoading(true);setError('');
    try{const result=await serverApi<{reviews:Row[]}>('/api/public/reviews');setReviews(result.reviews);}
    catch(cause){setError(failureMessage(cause,'تعذر تحميل آراء العملاء. تحقق من اتصالك ثم أعد المحاولة.'));}
    finally{setLoading(false);}
  },[]);
  useEffect(()=>{void load();},[load]);
  return <Page><header className="page-title"><div><span className="eyebrow">آراء العملاء</span><h1>تجارب حقيقية من عملائنا</h1><p>التقييمات المعروضة راجعها المتجر قبل النشر.</p></div></header>{error&&<div><p className="server-error" role="alert">{error}</p><button disabled={loading} onClick={()=>void load()}>إعادة المحاولة</button></div>}<section className="customer-card-grid" aria-busy={loading}>{loading?<div className="card" role="status">جارٍ تحميل آراء العملاء…</div>:reviews.map((review,index)=><article className="card" key={`${review.created_at}-${index}`}><h2 aria-label={`${review.rating} من 5 نجوم`}>{'★'.repeat(review.rating)}{'☆'.repeat(5-review.rating)}</h2><p>{review.comment||'تقييم شراء موثق.'}</p><small>{review.branch_name} · {localDate(review.created_at)}</small></article>)}{!loading&&!reviews.length&&!error&&<div className="card" role="status">لا توجد تقييمات منشورة بعد.</div>}</section></Page>;
}

export function DigitalReceiptPage() {
  const params=useParams<{id:string}>();
  const [receipt,setReceipt]=useState<Row|null>(null);
  const [error,setError]=useState('');
  const [loading,setLoading]=useState(true);
  const load=useCallback(async()=>{
    setLoading(true);setError('');setReceipt(null);
    try{setReceipt(await serverApi<Row>(`/api/customer/receipts/${params.id}`));}
    catch(cause){setError(failureMessage(cause,'تعذر تحميل الإيصال. تحقق من اتصالك ثم أعد المحاولة.'));}
    finally{setLoading(false);}
  },[params.id]);
  useEffect(()=>{void load();},[load]);
  return <Page><header className="page-title"><div><span className="eyebrow">إيصال رقمي</span><h1>تفاصيل مشترياتك</h1><p>يمكنك طباعة الإيصال أو اختيار الحفظ بصيغة PDF من نافذة الطباعة.</p></div><button disabled={!receipt||loading} onClick={()=>window.print()}>طباعة / حفظ PDF</button></header>{loading&&<div className="card" role="status">جارٍ تحميل الإيصال…</div>}{error&&<div><p className="server-error" role="alert">{error}</p><div className="page-actions"><button disabled={loading} onClick={()=>void load()}>إعادة المحاولة</button><a href="/customer">العودة إلى فواتيري</a></div></div>}{receipt&&<article className="card digital-receipt"><h2>{receipt.company||'Nexus ERP POS'}</h2><p>فاتورة: <bdi>{receipt.sale_number}</bdi></p><p>{receipt.branch_name} · {localDate(receipt.completed_at)}</p><p>طريقة الدفع: {receipt.payments.map((payment:Row)=>payment.method).join('، ')||'—'}</p><div className="table-wrap"><table aria-label="أصناف الفاتورة"><thead><tr><th scope="col">الصنف</th><th scope="col">الكمية</th><th scope="col">سعر الوحدة</th><th scope="col">الإجمالي</th></tr></thead><tbody>{receipt.items.map((item:Row)=><tr key={item.id}><td>{item.product_name}</td><td>{item.quantity} {item.unit_name}</td><td>{cash(item.unit_price)}</td><td>{cash(item.line_total)}</td></tr>)}</tbody><tfoot><tr><th colSpan={3} scope="row">الإجمالي</th><th>{cash(receipt.total)}</th></tr></tfoot></table></div>{receipt.receipt_footer&&<p>{receipt.receipt_footer}</p>}<p>شكرًا لزيارتكم</p></article>}</Page>;
}
