'use client';
import { useCallback, useEffect, useState, useRef, type FormEvent } from 'react';
import { serverApi } from '@/lib/client-api';
import { requestId } from '@/lib/client-request-id';
import { useRequestController } from '@/lib/client/use-request-controller';
import { initialFieldValue } from '@/lib/field-values';
import type { ResourceField } from '@/lib/server/resources';
import { ServerResourcePage } from '@/components/server-workspace';

type Data = { ar: string; en: string; history: string; fields: ResourceField[]; noteAr?: string; noteEn?: string; lookups: Record<string, { id: string; name: string }[]> };
export default function ServerAction({ action, lang }: { action: string; lang: 'ar' | 'en' }) {
  const requestKey=useRef('');
  const [result,setResult]=useState<Record<string,unknown>|null>(null);
  const ar = lang === 'ar'; const [data, setData] = useState<Data | null>(null); const [form, setForm] = useState<Record<string, unknown>>({});
  const [error, setError] = useState(''); const [notice, setNotice] = useState(''); const [busy, setBusy] = useState(false); const [version, setVersion] = useState(0);
  const startRequest = useRequestController();
  const load = useCallback(async () => {
    const controller = startRequest();
    setError('');
    try {
      const result = await serverApi<Data>('/api/actions/' + action, { signal: controller.signal });
      if (controller.signal.aborted) return;
      setData(result);
      setForm(Object.fromEntries(result.fields.map(field => [field.key, initialFieldValue(field,result.lookups)])));
    } catch (cause) { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Could not load this action.'); }
  }, [action, startRequest]);
  async function copyGiftCode() {
    setError('');
    try {
      if (!navigator.clipboard) throw new Error('Clipboard unavailable');
      await navigator.clipboard.writeText(String(result?.giftCode || ''));
      setNotice(ar ? 'تم نسخ كود بطاقة الهدية.' : 'Gift card code copied.');
    } catch {
      setError(ar ? 'تعذر النسخ التلقائي. حدد الكود الظاهر وانسخه يدويًا قبل مغادرة الصفحة.' : 'Automatic copy is unavailable. Select the displayed code and copy it manually before leaving.');
    }
  }
  // Reset everything that belongs to the previous action (one-time gift codes, reconciliation results, idempotency key)
  // because this component stays mounted while the user switches between action tabs.
  useEffect(() => { setError(''); setNotice(''); setData(null); setResult(null); requestKey.current = ''; void load(); }, [load]);
  async function save(event: FormEvent) {
    event.preventDefault(); if (busy) return; setBusy(true); setError(''); setNotice('');
    try { if(!requestKey.current)requestKey.current=requestId(); const payload=Object.fromEntries(Object.entries(form).map(([key,value])=>[key,data?.fields.find(field=>field.key===key)?.type==='datetime-local'&&value?new Date(String(value)).toISOString():value])); const saved=await serverApi<Record<string,unknown>>('/api/actions/' + action, { method: 'POST', body: JSON.stringify({...payload,requestKey:requestKey.current}) }); requestKey.current=''; setResult(saved); setNotice(ar ? 'تم حفظ العملية.' : 'Operation saved.'); setVersion(value => value + 1); await load(); window.dispatchEvent(new Event('gerges-bootstrap-refresh')); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Operation failed.'); }
    finally { setBusy(false); }
  }
  return <div className="page">{error && <div className="server-error" role="alert">{error}{!data&&<button type="button" onClick={()=>void load()}>{ar?"إعادة المحاولة":"Try again"}</button>}</div>}{notice && <div className="server-success" role="status">{notice}</div>}{Boolean(result?.giftCode)&&<div className='card server-records'><b>{ar?'كود بطاقة الهدية — احفظه قبل مغادرة الصفحة':'Gift card code — save before leaving'}</b><pre>{String(result?.giftCode)}</pre><button type="button" onClick={()=>void copyGiftCode()}>{ar?'نسخ الكود':'Copy code'}</button></div>}{result&&result.difference!==undefined&&<p>{ar?'فرق المطابقة':'Reconciliation difference'}: {String(result.difference)} — {String(result.status||'')}</p>}{data ? <><h1>{data[lang]}</h1>{(ar ? data.noteAr : data.noteEn) && <p className="card server-records">{ar ? data.noteAr : data.noteEn}</p>}<form className="card server-record-form" onSubmit={save}><div className="form-grid">{data.fields.map(field => <label key={field.key} className="field"><span>{field[lang]}</span>{field.type === 'boolean' ? <input type="checkbox" checked={Boolean(form[field.key])} onChange={event => { requestKey.current = ''; setForm({ ...form, [field.key]: event.target.checked }); }}/> : field.reference || field.options ? <select required={field.required} value={String(form[field.key] ?? '')} onChange={event => { requestKey.current = ''; setForm({ ...form, [field.key]: event.target.value }); }}><option value="">{ar ? 'اختر' : 'Choose'}</option>{field.options?.map(value => <option key={value}>{value}</option>)}{field.reference && data.lookups[field.reference]?.map(value => <option value={value.id} key={value.id}>{value.name}</option>)}</select> : <input required={field.required} type={field.type === 'number' ? 'number' : field.type === 'date' ? 'date' : field.type === 'datetime-local' ? 'datetime-local' : 'text'} min={field.min} max={field.max} step="any" maxLength={1000} value={String(form[field.key] ?? '')} onChange={event => { requestKey.current = ''; setForm({ ...form, [field.key]: event.target.value }); }}/>}</label>)}</div><button disabled={busy} className="primary">{busy ? (ar ? 'جارٍ الحفظ…' : 'Saving…') : (ar ? 'تأكيد العملية' : 'Confirm operation')}</button></form><ServerResourcePage key={version} resource={data.history} lang={lang}/></> : !error && <p role="status">{ar ? 'جارٍ التحميل…' : 'Loading…'}</p>}</div>;
}

