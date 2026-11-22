'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Archive, RotateCcw, Trash2, X } from 'lucide-react';
import { serverApi } from '@/lib/client-api';
import { requestId } from '@/lib/client-request-id';

type Outcome='DELETED'|'ARCHIVED'|'RESTORED';
type Preview={product:{id:string;name:string;sku:string;archivedAt:string|null};outcome:'DELETED'|'ARCHIVED';reasons:string[]};
export type ProductLifecycleResult={id:string;name:string;outcome:Outcome};
const reasonLabels:Record<string,[string,string]>={
  device_records:['سجل فحص أو ضمان جهاز','Device inspection or warranty history'],
  stock:['رصيد مخزون أو كمية محجوزة','Stock or reserved quantities'],movements:['حركات مخزون سابقة','Inventory history'],
  sales:['فواتير بيع أو مرتجعات','Sales or returns'],purchases:['مشتريات أو استلامات','Purchases or receipts'],
  transfers:['أذونات تحويل','Stock transfers'],online:['طلبات أونلاين','Online orders'],restaurant:['طلبات مطعم أو مكونات محفوظة معها','Restaurant orders or saved ingredients'],
  recipes:['وصفات أو إضافات مطعم','Recipes or modifiers'],counts:['جرد أو حجوزات مخزون','Stock counts or reservations'],batches:['تشغيلات مخزنية','Inventory lots'],labels:['سجل طباعة باركود','Barcode print history'],
};

export default function ProductLifecycleDialog({product,intent,lang,onClose,onCompleted}:{product:{id:string;name:string;sku:string};intent:'delete'|'restore';lang:'ar'|'en';onClose:()=>void;onCompleted:(result:ProductLifecycleResult)=>void}) {
  const ar=lang==='ar',t=(a:string,e:string)=>ar?a:e;
  const dialog=useRef<HTMLDialogElement>(null),requestKey=useRef(''),inFlight=useRef(false);
  const [preview,setPreview]=useState<Preview|null>(null),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const sequence=useRef(0);
  const load=useCallback(async()=>{
    const current=++sequence.current;setLoading(true);setError('');
    try{const data=await serverApi<Preview>(`/api/products/${product.id}/lifecycle`);if(current===sequence.current)setPreview(data);}
    catch(cause){if(current===sequence.current)setError(cause instanceof Error?cause.message:'Could not check product usage.');}
    finally{if(current===sequence.current)setLoading(false);}
  },[product.id]);
  useEffect(()=>{requestKey.current=requestId();dialog.current?.showModal();void load();return()=>{sequence.current++;};},[load]);
  const outcome:Outcome=intent==='restore'?'RESTORED':preview?.outcome||'DELETED';
  const alreadyArchived=intent==='delete'&&preview?.outcome==='ARCHIVED'&&Boolean(preview.product.archivedAt);
  const invalidRestore=intent==='restore'&&preview&&!preview.product.archivedAt;
  const label=outcome==='RESTORED'?t('استعادة المنتج','Restore product'):outcome==='ARCHIVED'?t('نقل إلى الأرشيف','Move to archive'):t('حذف نهائي','Delete permanently');
  async function confirm(){
    if(!preview||loading||alreadyArchived||invalidRestore||inFlight.current)return;
    inFlight.current=true;setBusy(true);setError('');
    try{const result=await serverApi<ProductLifecycleResult>(`/api/products/${product.id}/lifecycle`,{method:'POST',body:JSON.stringify({action:intent,expectedOutcome:outcome,requestKey:requestKey.current})});onCompleted(result);}
    catch(cause){setError(cause instanceof Error?cause.message:'Operation failed.');}
    finally{inFlight.current=false;setBusy(false);}
  }
  return <dialog ref={dialog} className="product-lifecycle-dialog" aria-labelledby="product-lifecycle-title" onCancel={event=>{event.preventDefault();if(!busy)onClose();}}>
    <header><h2 id="product-lifecycle-title">{intent==='restore'?t('استعادة من الأرشيف','Restore from archive'):t('حذف المنتج','Delete product')}</h2><button type="button" disabled={busy} aria-label={t('إغلاق','Close')} onClick={onClose}><X size={18}/></button></header>
    <p className="product-removal-identity"><b>{preview?.product.name||product.name}</b><bdi>{preview?.product.sku||product.sku}</bdi></p>
    {loading?<p role="status">{t('جارٍ فحص ارتباطات المنتج…','Checking product references…')}</p>:preview&&<>
      {intent==='restore'?<p>{invalidRestore?t('المنتج نشط بالفعل. حدّث القائمة.','This product is already active. Refresh the list.'):t('سيظهر المنتج في الأصناف النشطة مجددًا بنفس الكود والأسعار والمخزون المحفوظ.','The product will become active again with its existing code, prices and stock.')}</p>:preview.outcome==='DELETED'?<p>{t('المنتج غير مستخدم في أي سجل تشغيلي. سيُحذف نهائيًا مع أسعاره وباركوداته، ولن يمكن استعادته من الأرشيف.','This product has no operating records. It will be permanently deleted with its prices and barcodes and cannot be restored from the archive.')}</p>:<>
        <p>{alreadyArchived?t('المنتج مؤرشف بالفعل. ارتباطاته تمنع الحذف النهائي، ويمكنك استعادته من قائمة الأرشيف.','This product is already archived. Its references prevent permanent deletion; you can restore it from the archive.'):t('المنتج مرتبط بسجلات محفوظة؛ سيتم نقله للأرشيف وإخفاؤه من البيع مع الاحتفاظ بالمخزون والفواتير. تقدر تستعيده لاحقًا.','This product has saved records. It will be archived and hidden from sales while preserving stock and invoices. You can restore it later.')}</p>
        <ul>{preview.reasons.map(reason=><li key={reason}>{reasonLabels[reason]?.[ar?0:1]||reason}</li>)}</ul>
      </>}
    </>}
    {error&&<div className="server-error" role="alert">{error}</div>}
    <footer><button type="button" autoFocus disabled={busy} onClick={onClose}>{t('إلغاء','Cancel')}</button><button type="button" disabled={busy||loading} onClick={()=>void load()}>{t('إعادة الفحص','Recheck')}</button><button type="button" className={outcome==='DELETED'?'product-delete-confirm':'primary'} disabled={busy||loading||!preview||Boolean(alreadyArchived)||Boolean(invalidRestore)} onClick={()=>void confirm()}>{outcome==='RESTORED'?<RotateCcw size={16}/>:outcome==='ARCHIVED'?<Archive size={16}/>:<Trash2 size={16}/>} {busy?t('جارٍ الحفظ…','Saving…'):label}</button></footer>
  </dialog>;
}
