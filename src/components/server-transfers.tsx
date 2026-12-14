'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { serverApi } from '@/lib/client-api';
import { useRequestController } from '@/lib/client/use-request-controller';
import { requestId } from '@/lib/client-request-id';

type Warehouse = { id:string; name:string; branchName:string; branchId:string; isDistributionCenter:boolean };
type Product = { id:string; name:string; sku:string; unitId:string; unitName:string };
type Transfer = { id:string; transferNumber:string; status:string; sourceBranchId:string; destinationBranchId:string; sourceWarehouse:string; destinationWarehouse:string; notes:string; requestedAt:string; items:{productName:string;sku:string;unitName:string;quantity:number;dispatchedQuantity:number;receivedQuantity:number}[] };
type Data = { transfers:Transfer[]; sources:Warehouse[]; destinations:Warehouse[]; products:Product[]; balances:{warehouseId:string;productId:string;available:string}[]; canCreate:boolean; actorBranchId:string|null };
type Draft = { sourceWarehouseId:string; destinationWarehouseId:string; notes:string; requestKey:string; items:{productId:string;quantity:string}[] };
const statuses:Record<string,[string,string]> = {DRAFT:['مسودة','Draft'],PENDING_APPROVAL:['بانتظار الاعتماد','Pending approval'],APPROVED:['معتمد','Approved'],LOADED:['تم التحميل','Loaded'],IN_TRANSIT:['في الطريق','In transit'],RECEIVED:['تم الاستلام','Received'],REJECTED:['مرفوض','Rejected'],CANCELLED:['ملغي','Cancelled']};
const actions:Record<string,[string,string,string][]> = {
  DRAFT:[['PENDING_APPROVAL','إرسال للاعتماد','transfers.create'],['CANCELLED','إلغاء','transfers.create']],
  PENDING_APPROVAL:[['APPROVED','اعتماد','transfers.approve'],['REJECTED','رفض','transfers.approve'],['CANCELLED','إلغاء','transfers.create']],
  APPROVED:[['LOADED','تأكيد التحميل','transfers.dispatch'],['CANCELLED','إلغاء','transfers.create']],
  LOADED:[['IN_TRANSIT','إرسال وخصم المخزون','transfers.dispatch']],
  IN_TRANSIT:[['RECEIVED','استلام وإضافة المخزون','transfers.receive']],
};
const filters:Record<string,string>={'transfer-approval':'PENDING_APPROVAL','transfer-approve':'PENDING_APPROVAL','transfer-rejected':'REJECTED','transfer-loaded':'LOADED','transfer-transit':'IN_TRANSIT','transfer-arrival':'IN_TRANSIT'};

export default function ServerTransfers({lang,nodeId,permissions}:{lang:'ar'|'en';nodeId:string;permissions:string[]}) {
  const ar=lang==='ar', t=(a:string,e:string)=>ar?a:e;
  const [data,setData]=useState<Data|null>(null),[draft,setDraft]=useState<Draft|null>(null);
  const [busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[error,setError]=useState(''),[notice,setNotice]=useState(''),[search,setSearch]=useState('');
  const [filter,setFilter]=useState(filters[nodeId]||'');
  const retries=useRef(new Map<string,string>()),lastNodeId=useRef(''),inFlight=useRef(false);
  const startRequest=useRequestController();
  const load=useCallback(async(silent = false)=>{
    const controller=startRequest();setError('');
    if (!silent) setLoading(true);
    try{
      const result = await serverApi<Data>('/api/transfers',{signal:controller.signal});
      if(controller.signal.aborted)return;
      setData(result);
    }catch(cause){
      if(controller.signal.aborted)return;
      setData(null);setError(cause instanceof Error?cause.message:'Load failed');
    }finally{
      if(!controller.signal.aborted)setLoading(false);
    }
  },[startRequest]);
  useEffect(()=>{
    void load();
  },[load]);
  useEffect(()=>{
    setFilter(filters[nodeId] || '');
  },[nodeId]);
  function newDraft(current:Data){const source=current.sources[0]?.id||'';return {sourceWarehouseId:source,destinationWarehouseId:'',notes:'',requestKey:requestId(),items:[{productId:'',quantity:''}]};}
  useEffect(()=>{
    if(nodeId!=='transfer-new'){
      lastNodeId.current = nodeId;
      return;
    }
    if(data?.canCreate && lastNodeId.current !== 'transfer-new'){
      setDraft(newDraft(data));
      lastNodeId.current = 'transfer-new';
    }
  },[data,nodeId]);
  function updateDraft(change:Partial<Draft>){if(draft)setDraft({...draft,...change,requestKey:requestId()});}
  async function save(event:FormEvent){
    event.preventDefault();if(!draft||!data||inFlight.current)return;
    if(new Set(draft.items.map(item=>item.productId)).size!==draft.items.length){setError(t('اجمع كمية الصنف المكرر في سطر واحد.','Combine duplicate items in one line.'));return;}
    inFlight.current=true;setBusy(true);setError('');setNotice('');
    try{const result=await serverApi<{transfer_number:string}>('/api/transfers',{method:'POST',body:JSON.stringify({...draft,items:draft.items.map(item=>({productId:item.productId,quantity:Number(item.quantity),unitId:data.products.find(p=>p.id===item.productId)?.unitId}))})});setDraft(null);setNotice(t('تم حفظ التحويل: ','Transfer saved: ')+result.transfer_number);await load();}
    catch(cause){setError(cause instanceof Error?cause.message:'Save failed');}finally{inFlight.current=false;setBusy(false);}
  }
  async function transition(row:Transfer,status:string,label:string){
    if(inFlight.current||!window.confirm(`${label} — ${row.transferNumber}؟`))return;
    const operation=row.id+':'+status,key=retries.current.get(operation)||requestId();retries.current.set(operation,key);
    inFlight.current=true;setBusy(true);setError('');setNotice('');
    try{await serverApi(`/api/transfers/${row.id}/status`,{method:'POST',body:JSON.stringify({status,requestKey:key})});retries.current.delete(operation);setNotice(t('تم تحديث التحويل والمخزون حسب المرحلة.','Transfer and stock updated for this stage.'));await load();window.dispatchEvent(new Event('gerges-bootstrap-refresh'));}
    catch(cause){setError(cause instanceof Error?cause.message:'Operation failed');}finally{inFlight.current=false;setBusy(false);}
  }
  const can=(permission:string)=>permissions.includes('system.admin')||permissions.includes(permission);
  const rows=data?.transfers.filter(row=>(!filter||row.status===filter)&&`${row.transferNumber} ${row.sourceWarehouse} ${row.destinationWarehouse} ${row.items.map(item=>item.productName+' '+item.sku).join(' ')}`.toLowerCase().includes(search.trim().toLowerCase()))||[];
  function exportRows(){const values=[['transfer','date','source','destination','status','sku','product','unit','requested','dispatched','received'],...rows.flatMap(row=>row.items.map(item=>[row.transferNumber,row.requestedAt,row.sourceWarehouse,row.destinationWarehouse,statuses[row.status]?.[ar?0:1]||row.status,item.sku,item.productName,item.unitName,item.quantity,item.dispatchedQuantity,item.receivedQuantity]))];const csv=values.map(row=>row.map(value=>'"'+String(value??'').replace(/^(?:[\t\r\n\v\f ]*[=+\-@]|[\t\r\n])/,"'$&").replaceAll('"','""')+'"').join(',')).join('\r\n');const url=URL.createObjectURL(new Blob(['\uFEFF'+csv],{type:'text/csv;charset=utf-8'}));const link=document.createElement('a');link.href=url;link.download='stock-transfers.csv';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
  return <div className="page"><div className="page-title"><div><h1>{t('تحويلات المخزون للفروع','Branch stock transfers')}</h1><p>{t('يُخصم المخزون عند الإرسال، ويُضاف للفرع بعد تأكيد الاستلام. المسودة والاعتماد لا يحجزان الكمية.','Stock leaves on dispatch and reaches the branch on receipt. Drafts and approval do not reserve stock.')}</p></div><div className="page-actions"><button disabled={busy||loading} onClick={()=>{setError('');void load();}}>{t('تحديث','Refresh')}</button>{data?.canCreate&&<button title={!data.sources.length||data.destinations.length<2?t('يلزم مخزن مصدر ومخزن آخر للاستلام. راجع إعدادات المخازن.','A source and a different receiving warehouse are required. Review warehouse settings.'):undefined} className="primary" disabled={busy||!data.sources.length||data.destinations.length<2} onClick={()=>{setDraft(newDraft(data));setError('');setNotice('');}}>{t('تحويل جديد','New transfer')}</button>}</div></div>
    <div className="page-actions"><button disabled={loading||!rows.length} onClick={exportRows}>{t('تصدير التحويلات المعروضة CSV','Export displayed transfers CSV')}</button></div>
    {error&&<p className="server-error" role="alert">{error}</p>}{notice&&<p className="server-success" role="status">{notice}</p>}
    {draft&&data&&<form className="card server-record-form" onSubmit={save}><fieldset disabled={busy} className="operations-fieldset"><h2>{t('إذن تحويل جديد','New stock transfer')}</h2><div className="form-grid">
      <label className="field"><span>{t('المخزن المصدر','Source warehouse')}</span><select required value={draft.sourceWarehouseId} onChange={event=>updateDraft({sourceWarehouseId:event.target.value,destinationWarehouseId:draft.destinationWarehouseId===event.target.value?'':draft.destinationWarehouseId})}>{data.sources.map(w=><option key={w.id} value={w.id}>{w.branchName} · {w.name}{w.isDistributionCenter?t(' — المصدر الرئيسي',' — distribution center'):''}</option>)}</select></label>
      <label className="field"><span>{t('المخزن المستلم','Destination warehouse')}</span><select required value={draft.destinationWarehouseId} onChange={event=>updateDraft({destinationWarehouseId:event.target.value})}><option value="">{t('اختر الفرع المستلم','Choose a destination')}</option>{data.destinations.filter(w=>w.id!==draft.sourceWarehouseId).map(w=><option key={w.id} value={w.id}>{w.branchName} · {w.name}</option>)}</select></label>
    </div>{draft.items.map((item,index)=>{const product=data.products.find(p=>p.id===item.productId),available=Number(data.balances.find(b=>b.warehouseId===draft.sourceWarehouseId&&b.productId===item.productId)?.available||0);return <div className="transfer-line" key={index}>
      <label className="field"><span>{t('الصنف','Product')} {index+1}</span><select required value={item.productId} onChange={event=>updateDraft({items:draft.items.map((line,i)=>i===index?{...line,productId:event.target.value}:line)})}><option value="">{t('اختر الصنف','Choose a product')}</option>{data.products.map(p=><option key={p.id} value={p.id}>{p.name} · {p.sku}</option>)}</select></label>
      <label className="field"><span>{t('الكمية بوحدة المخزون','Quantity in inventory units')} {product?.unitName}</span><input required type="number" min="0.000001" step="0.000001" value={item.quantity} onChange={event=>updateDraft({items:draft.items.map((line,i)=>i===index?{...line,quantity:event.target.value}:line)})}/></label>
      <span>{t('المتاح الآن: ','Available now: ')}{available} {product?.unitName}{Number(item.quantity)>available&&<small className="server-error">{t('الكمية أكبر من المتاح. يلزم استلام مخزون قبل إرسال التحويل.','Receive more stock before dispatching this quantity.')}</small>}</span><button type="button" disabled={draft.items.length===1} onClick={()=>updateDraft({items:draft.items.filter((_,i)=>i!==index)})}>{t('حذف السطر','Remove line')}</button>
    </div>;})}<div className="page-actions"><button type="button" disabled={draft.items.length>=100} onClick={()=>updateDraft({items:[...draft.items,{productId:'',quantity:''}]})}>{t('إضافة صنف','Add item')}</button></div><label className="field"><span>{t('ملاحظات التحويل','Transfer notes')}</span><textarea maxLength={1000} value={draft.notes} onChange={event=>updateDraft({notes:event.target.value})}/></label><div className="page-actions"><button className="primary">{t('حفظ المسودة','Save draft')}</button><button type="button" onClick={()=>setDraft(null)}>{t('إلغاء','Cancel')}</button></div></fieldset></form>}
    <section className="card server-records"><div className="form-grid"><label className="field"><span>{t('بحث برقم التحويل أو المخزن أو الصنف','Search transfer, warehouse or product')}</span><input type="search" value={search} onChange={event=>setSearch(event.target.value)}/></label><label className="field"><span>{t('الحالة','Status')}</span><select value={filter} onChange={event=>setFilter(event.target.value)}><option value="">{t('كل الحالات','All statuses')}</option>{Object.entries(statuses).map(([key,label])=><option key={key} value={key}>{label[ar?0:1]}</option>)}</select></label></div><p>{t('آخر 200 تحويل داخل نطاق صلاحياتك. افتح التفاصيل لمراجعة الأصناف قبل الاعتماد أو الاستلام.','Latest 200 transfers within your access. Review item details before approving or receiving.')}</p>
    {loading?<p role="status">{t('جارٍ التحميل…','Loading…')}</p>:<div className="table-wrap"><table><thead><tr>{[t('رقم التحويل / التاريخ','Transfer / date'),t('من ← إلى','Source → destination'),t('الحالة','Status'),t('الأصناف','Items'),t('الإجراءات','Actions')].map(label=><th key={label}>{label}</th>)}</tr></thead><tbody>{rows.map(row=><tr key={row.id}><td>{row.transferNumber}<small>{new Date(row.requestedAt).toLocaleString(ar?'ar-EG':'en-GB')}</small></td><td>{row.sourceWarehouse}<br/>← {row.destinationWarehouse}</td><td>{statuses[row.status]?.[ar?0:1]||row.status}</td><td><details><summary>{row.items.length} {t('صنف — عرض التفاصيل','items — details')}</summary>{row.items.map((item,i)=><p key={i}>{item.productName} · {item.sku}<br/>{t('المطلوب','Requested')}: {item.quantity} {item.unitName} · {t('المرسل','Dispatched')}: {item.dispatchedQuantity} · {t('المستلم','Received')}: {item.receivedQuantity}</p>)}{row.notes&&<p>{row.notes}</p>}</details></td><td><div className="page-actions">{actions[row.status]?.filter(([status,,permission])=>can(permission)&&(!data?.actorBranchId||data.actorBranchId===(status==='RECEIVED'?row.destinationBranchId:row.sourceBranchId))).map(([status,label])=><button key={status} disabled={busy} onClick={()=>void transition(row,status,ar?label:statuses[status][1])}>{ar?label:statuses[status][1]}</button>)}</div></td></tr>)}</tbody></table>{!rows.length&&<div className="empty-state"><p>{error?t('تعذر تحميل التحويلات. استخدم زر التحديث لإعادة المحاولة.','Transfers could not be loaded. Use Refresh to try again.'):t('لا توجد تحويلات مطابقة للبحث والحالة المحددين.','No transfers match the selected search and status.')}</p>{(search.trim()||filter)&&<button type="button" onClick={()=>{setSearch('');setFilter('');}}>{t('مسح الفلاتر','Clear filters')}</button>}</div>}</div>}</section>
  </div>;
}
