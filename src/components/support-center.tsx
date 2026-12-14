'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { AlertTriangle, Bell, Check, CheckCircle2, Clock3, LifeBuoy, MessageSquare, Plus, RotateCcw, Send, ShieldCheck, Ticket, UserRound, X } from 'lucide-react';
import type { SupportCategory, SupportPriority, SupportStatus } from '@/lib/domain/support';

type Lang = 'ar' | 'en';
type Branch = { id:string; name:string };
type Agent = { id:string; displayName:string; branchId:string|null };
type TicketRow = {
  id:string; ticketNumber:string; reference?:string; branchId:string; branchName:string; subject:string;
  category:SupportCategory; priority:SupportPriority; status:SupportStatus; description:string;
  requiresApproval:boolean; createdBy:string; creatorName:string; assignedTo:string|null; assigneeName:string|null;
  approvedBy?:string|null; approverName?:string|null; approvalNote?:string|null; createdAt:string; updatedAt:string;
  dueAt?:string; firstResponseAt?:string|null; resolvedAt?:string|null; messageCount?:number;
};
type Message = {id:string; message:string; messageType:'COMMENT'|'SYSTEM'; createdAt:string; authorId:string|null; authorName:string;attachments?:{id:string;fileName:string;contentType:string;size:number}[]};
type EventRow = {id:string;eventType:string;previousValue:string|null;nextValue:string|null;note:string|null;createdAt:string;actorId:string|null;actorName:string};
type Detail = {ticket:TicketRow;messages:Message[];events:EventRow[];canViewAll:boolean;actorId:string};
type ListResult = {tickets:TicketRow[];summary:{status:SupportStatus;count:number}[];branches:Branch[];agents:Agent[];branchId:string|null;allTickets:boolean;overdueCount:number};

const categories:SupportCategory[]=['GENERAL','TECHNICAL','ACCESS','SALES','INVENTORY','CUSTOMER','OTHER'];
const priorities:SupportPriority[]=['NORMAL','IMPORTANT','URGENT','CRITICAL'];
const statuses:SupportStatus[]=['PENDING_APPROVAL','OPEN','IN_PROGRESS','WAITING','RESOLVED','CLOSED','REJECTED'];

async function requestJson<T>(url:string, init?:RequestInit):Promise<T>{
  const response=await fetch(url,{credentials:'include',cache:'no-store',...init});
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(data.error||'تعذر تنفيذ الطلب.');
  return data as T;
}

function SupportCenter({lang,branches:initialBranches,branchId:initialBranchId,actorBranchId,actorId,permissions}:{lang:Lang;branches:Branch[];branchId?:string;actorBranchId:string|null;actorId:string;permissions:string[]}){
  const ar=lang==='ar';
  const admin=permissions.includes('system.admin');
  const has=(permission:string)=>admin||permissions.includes(permission);
  const canCreate=has('support.create');
  const canManage=has('support.manage');
  const canApprove=has('support.approve');
  const canAssign=has('support.assign')||canManage;
  const [branches,setBranches]=useState(initialBranches);
  const [branch,setBranch]=useState(initialBranchId||actorBranchId||initialBranches[0]?.id||'');
  const [tickets,setTickets]=useState<TicketRow[]>([]);
  const [summary,setSummary]=useState<ListResult['summary']>([]);
  const [overdueCount,setOverdueCount]=useState(0);
  const [agents,setAgents]=useState<Agent[]>([]);
  const [query,setQuery]=useState('');
  const [statusFilter,setStatusFilter]=useState('');
  const [priorityFilter,setPriorityFilter]=useState('');
  const [overdueOnly,setOverdueOnly]=useState(false);
  const [unassignedOnly,setUnassignedOnly]=useState(false);
  const [selectedId,setSelectedId]=useState('');
  const [detail,setDetail]=useState<Detail|null>(null);
  const [detailRefresh,setDetailRefresh]=useState(0);
  const [listLoading,setListLoading]=useState(true);
  const [detailLoading,setDetailLoading]=useState(false);
  const [formOpen,setFormOpen]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [message,setMessage]=useState('');
  const [formError,setFormError]=useState('');
  const [subject,setSubject]=useState('');
  const [description,setDescription]=useState('');
  const [category,setCategory]=useState<SupportCategory>('GENERAL');
  const [priority,setPriority]=useState<SupportPriority>('NORMAL');
  const [assignee,setAssignee]=useState('');
  const [requiresApproval,setRequiresApproval]=useState(false);
  const [createFiles,setCreateFiles]=useState<File[]>([]);
  const [reply,setReply]=useState('');
  const [replyFiles,setReplyFiles]=useState<File[]>([]);
  const [approvalNote,setApprovalNote]=useState('');
  const [currentAssignee,setCurrentAssignee]=useState('');
  const [actionError,setActionError]=useState('');
  const listSequence=useRef(0);
  const draftTicketId=useRef('');
  const replyDrafts=useRef<Record<string,{reply:string;files:File[]}>>({});

  useEffect(()=>{
    if(draftTicketId.current===selectedId)return;
    if(draftTicketId.current)replyDrafts.current[draftTicketId.current]={reply,files:replyFiles};
    const saved=replyDrafts.current[selectedId];
    setReply(saved?.reply||'');setReplyFiles(saved?.files||[]);setApprovalNote('');
    draftTicketId.current=selectedId;
  },[selectedId]);

  useEffect(()=>{
    const openTicket=(event:Event)=>{const id=(event as CustomEvent).detail;if(typeof id==='string'&&id)setSelectedId(id);};
    window.addEventListener('gerges-support-open',openTicket);
    try{const pending=sessionStorage.getItem('gerges-open-support-ticket');if(pending){sessionStorage.removeItem('gerges-open-support-ticket');setSelectedId(pending);}}catch{}
    return()=>window.removeEventListener('gerges-support-open',openTicket);
  },[]);

  useEffect(()=>{setBranches(initialBranches);if(actorBranchId){setBranch(actorBranchId);return;}if(initialBranchId)setBranch(initialBranchId);else if(!branch&&initialBranches[0])setBranch(initialBranches[0].id);},[initialBranches,initialBranchId,actorBranchId]);

  const refreshList=useCallback(async()=>{
    const sequence=++listSequence.current;
    setListLoading(true);setError('');
    try{
      const params=new URLSearchParams();if(branch)params.set('branchId',branch);if(query.trim())params.set('q',query.trim());if(statusFilter)params.set('status',statusFilter);if(priorityFilter)params.set('priority',priorityFilter);if(overdueOnly)params.set('overdue','1');if(unassignedOnly)params.set('unassigned','1');
      const data=await requestJson<ListResult>(`/api/support?${params.toString()}`);
      if(sequence!==listSequence.current)return;
      setTickets(data.tickets);setSummary(data.summary);setAgents(data.agents);setOverdueCount(data.overdueCount||0);if(data.branches.length)setBranches(data.branches);
      setSelectedId(current=>current&&data.tickets.some(t=>t.id===current)?current:(data.tickets[0]?.id||''));
    }catch(cause){if(sequence===listSequence.current)setError(cause instanceof Error?cause.message:'تعذر تحميل التذاكر.');}
    finally{if(sequence===listSequence.current)setListLoading(false);}
  },[branch,query,statusFilter,priorityFilter,overdueOnly,unassignedOnly]);

  useEffect(()=>{const timer=window.setTimeout(()=>{void refreshList();},query?250:0);return()=>{window.clearTimeout(timer);listSequence.current++;};},[refreshList,query]);

  useEffect(()=>{
    if(!selectedId){setDetail(null);return;}
    let live=true;setDetailLoading(true);setActionError('');
    requestJson<Detail>(`/api/support/${encodeURIComponent(selectedId)}`).then(data=>{if(live){setDetail(data);setCurrentAssignee(data.ticket.assignedTo||'');}}).catch(cause=>{if(live){setDetail(null);setActionError(cause instanceof Error?cause.message:'تعذر فتح التذكرة.');}}).finally(()=>{if(live)setDetailLoading(false);});
    return()=>{live=false;};
  },[selectedId,detailRefresh]);

  const createTicket=async(event:FormEvent)=>{
    event.preventDefault();if(busy)return;setFormError('');setBusy(true);
    try{
      const payload={subject,description,category,priority,branchId:branch,requiresApproval,assignedTo:assignee||null};
      let init:RequestInit;
      if(createFiles.length){const form=new FormData();for(const [key,value] of Object.entries(payload))form.set(key,value===null?'':String(value));createFiles.forEach(file=>form.append('files',file));init={method:'POST',body:form};}
      else init={method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)};
      const data=await requestJson<{ticket:TicketRow}>('/api/support',init);
      setSubject('');setDescription('');setCategory('GENERAL');setPriority('NORMAL');setAssignee('');setRequiresApproval(false);setCreateFiles([]);setFormOpen(false);setSelectedId(data.ticket.id);setMessage(ar?`تم إنشاء التذكرة ${data.ticket.reference||`SR-${data.ticket.ticketNumber.padStart(6,'0')}`} وإرسال الإشعارات.`:'Ticket created and notifications sent.');window.dispatchEvent(new Event('gerges-notifications-refresh'));
      await refreshList();setDetailRefresh(value=>value+1);
    }catch(cause){setFormError(cause instanceof Error?cause.message:'تعذر إنشاء التذكرة.');}
    finally{setBusy(false);}
  };

  const perform=async(payload:Record<string,unknown>,successText:string):Promise<boolean>=>{
    if(!selectedId||busy)return false;setBusy(true);setActionError('');setMessage('');
    try{await requestJson(`/api/support/${encodeURIComponent(selectedId)}`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});setMessage(successText);setApprovalNote('');window.dispatchEvent(new Event('gerges-notifications-refresh'));await refreshList();setDetailRefresh(value=>value+1);return true;}
    catch(cause){setActionError(cause instanceof Error?cause.message:'تعذر تحديث التذكرة.');return false;}
    finally{setBusy(false);}
  };

  const submitReply=async(event:FormEvent)=>{
    event.preventDefault();if(busy||(!reply.trim()&&!replyFiles.length))return;
    if(!replyFiles.length){if(await perform({action:'reply',message:reply},ar?'تم إرسال الرد وإشعار الأطراف المعنية.':'Reply sent and recipients notified.'))setReply('');return;}
    if(!selectedId)return;setBusy(true);setActionError('');setMessage('');
    try{
      const form=new FormData();form.set('message',reply);replyFiles.forEach(file=>form.append('files',file));
      await requestJson(`/api/support/${encodeURIComponent(selectedId)}`,{method:'POST',body:form});
      setReply('');setReplyFiles([]);setMessage(ar?'تم إرسال الرسالة والمرفقات، وإشعار الأطراف المعنية.':'Message and attachments sent; recipients notified.');window.dispatchEvent(new Event('gerges-notifications-refresh'));await refreshList();setDetailRefresh(value=>value+1);
    }catch(cause){setActionError(cause instanceof Error?cause.message:'تعذر إرسال الرسالة أو المرفقات.');}
    finally{setBusy(false);}
  };
  const count=(status:SupportStatus)=>summary.find(row=>row.status===status)?.count||0;
  const statusName=(value:SupportStatus)=>({PENDING_APPROVAL:ar?'بانتظار الاعتماد':'Pending approval',OPEN:ar?'مفتوحة':'Open',IN_PROGRESS:ar?'قيد المعالجة':'In progress',WAITING:ar?'بانتظار رد':'Waiting',RESOLVED:ar?'تم الحل':'Resolved',CLOSED:ar?'مغلقة':'Closed',REJECTED:ar?'مرفوضة':'Rejected'} as const)[value];
  const priorityName=(value:SupportPriority)=>({NORMAL:ar?'عادية':'Normal',IMPORTANT:ar?'مهمة':'Important',URGENT:ar?'عاجلة':'Urgent',CRITICAL:ar?'حرجة':'Critical'} as const)[value];
  const categoryName=(value:SupportCategory)=>({GENERAL:ar?'عامة':'General',TECHNICAL:ar?'مشكلة تقنية':'Technical',ACCESS:ar?'صلاحيات أو دخول':'Access',SALES:ar?'المبيعات':'Sales',INVENTORY:ar?'المخزون':'Inventory',CUSTOMER:ar?'عميل':'Customer',OTHER:ar?'أخرى':'Other'} as const)[value];
  const time=(value:string)=>new Intl.DateTimeFormat(ar?'ar-EG':'en-US',{dateStyle:'medium',timeStyle:'short'}).format(new Date(value));
  const isOverdue=(ticket:TicketRow)=>!!ticket.dueAt&&new Date(ticket.dueAt).getTime()<Date.now()&&!['RESOLVED','CLOSED','REJECTED'].includes(ticket.status);
  const replyTemplates=ar?[
    'نؤكد استلام طلبك وبدأنا مراجعته. سنرسل لك تحديثًا هنا عند توفره.',
    'لمساعدتنا في حل المشكلة، نرجو إرسال خطوات تكرارها ووقت حدوثها وأي صورة توضيحية.',
    'تم تصعيد الطلب للفريق المختص لمراجعته، وسيظهر أي تحديث جديد في هذه التذكرة.',
    'تم تنفيذ الإجراء المطلوب. برجاء التأكد وإبلاغنا إذا استمرت المشكلة.'
  ]:[
    'We have received your request and started reviewing it. We will post an update here when available.',
    'To help us resolve this, please share the steps to reproduce it, when it occurred, and any relevant screenshot.',
    'This request has been escalated to the relevant team for review. Updates will appear in this ticket.',
    'The requested action has been completed. Please verify and let us know if the issue persists.'
  ];
  const responseElapsed=(ticket:TicketRow)=>ticket.firstResponseAt?Math.max(0,Math.round((new Date(ticket.firstResponseAt).getTime()-new Date(ticket.createdAt).getTime())/60000)):null;
  const canReply=!!detail&&(has('support.reply')||(detail.ticket.createdBy===actorId&&canCreate))&&!['CLOSED','REJECTED'].includes(detail.ticket.status);
  const isOwner=detail?.ticket.createdBy===actorId;
  const canManageCurrent=canManage&&!!detail;
  const canApproveCurrent=canApprove&&detail?.ticket.status==='PENDING_APPROVAL'&&detail.ticket.createdBy!==actorId;

  return <div className="page support-page" dir={ar?'rtl':'ltr'}>
    <div className="page-title support-page-title"><div><div className="trail">{ar?'خدمة ومتابعة':'Service & Follow-up'}</div><h1><LifeBuoy size={28}/>{ar?'تذاكر الدعم والشكاوى':'Support & Complaints'}</h1><p>{ar?'سجل طلبك برقم متابعة، وحدد أهميته، وتابع الردود والاعتماد من مكان واحد.':'Submit a numbered request, set its priority, and follow replies and approvals in one place.'}</p></div>{canCreate&&<button type="button" className="primary support-new-button" disabled={busy} aria-expanded={formOpen} aria-controls="support-create-form" onClick={()=>setFormOpen(value=>!value)}><Plus size={17}/>{formOpen?(ar?'إغلاق النموذج':'Close form'):(ar?'تذكرة جديدة':'New ticket')}</button>}</div>

    {message&&<div className="support-flash success" role="status"><CheckCircle2 size={18}/><span>{message}</span><button type="button" aria-label={ar?'إغلاق':'Dismiss'} onClick={()=>setMessage('')}><X size={16}/></button></div>}
    {error&&<div className="support-flash error" role="alert"><AlertTriangle size={18}/><span>{error}</span><button type="button" onClick={()=>void refreshList()}>{ar?'إعادة المحاولة':'Retry'}</button></div>}

    <div className="support-summary">
      {([
        ['OPEN',ar?'مفتوحة':'Open',Ticket],['PENDING_APPROVAL',ar?'بانتظار الاعتماد':'Pending approval',ShieldCheck],['IN_PROGRESS',ar?'قيد المعالجة':'In progress',Clock3],['RESOLVED',ar?'تم حلها':'Resolved',CheckCircle2]
      ] as const).map(([status,label,Icon])=><div className={`support-stat support-stat-${status.toLowerCase()}`} key={status}><span className="support-stat-icon"><Icon size={18}/></span><span><small>{label}</small><strong>{count(status)}</strong></span></div>)}
      <div className="support-stat support-stat-overdue"><span className="support-stat-icon"><AlertTriangle size={18}/></span><span><small>{ar?'تجاوزت موعد الاستجابة':'Past response target'}</small><strong>{overdueCount}</strong></span></div>
    </div>

    {formOpen&&canCreate&&<form id="support-create-form" className="card support-form" onSubmit={createTicket} aria-busy={busy}>
      <div className="support-section-head"><div><h2>{ar?'إرسال تذكرة جديدة':'Submit a new ticket'}</h2><p>{ar?'سيظهر رقم SR تلقائيًا، وسيتم إرسال إشعار للمسؤولين أو الموظف المحدد.':'An SR number is created automatically, and the assignee or support team will be notified.'}</p></div><Bell size={19}/></div>
      <fieldset disabled={busy} style={{border:0,padding:0,minWidth:0,display:'grid',gap:17}}>
      <div className="support-form-grid">
        <label>{ar?'عنوان المشكلة':'Subject'}<input required minLength={3} maxLength={160} value={subject} onChange={event=>setSubject(event.target.value)} placeholder={ar?'مثال: مشكلة في اعتماد مرتجع':'e.g. Return approval issue'}/></label>
        <label>{ar?'نوع الطلب':'Category'}<select value={category} onChange={event=>setCategory(event.target.value as SupportCategory)}>{categories.map(value=><option key={value} value={value}>{categoryName(value)}</option>)}</select></label>
        <label>{ar?'الأهمية':'Priority'}<select value={priority} onChange={event=>setPriority(event.target.value as SupportPriority)}>{priorities.map(value=><option key={value} value={value}>{priorityName(value)}</option>)}</select></label>
        {!actorBranchId&&branches.length>0&&<label>{ar?'الفرع':'Branch'}<select value={branch} onChange={event=>setBranch(event.target.value)} required>{branches.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>}
        {canAssign&&agents.length>0&&<label>{ar?'إرسال إلى موظف مختص':'Assign to a support user'}<select value={assignee} onChange={event=>setAssignee(event.target.value)}><option value="">{ar?'إرسال لفريق الدعم':'Send to support team'}</option>{agents.map(agent=><option key={agent.id} value={agent.id}>{agent.displayName}</option>)}</select></label>}
        <label className="support-description-field">{ar?'تفاصيل الشكوى أو الطلب':'Details'}<textarea required minLength={10} maxLength={4000} rows={4} value={description} onChange={event=>setDescription(event.target.value)} placeholder={ar?'اشرح المشكلة والخطوات التي أدت إليها وأي تفاصيل تساعد في حلها.':'Describe the issue, steps to reproduce, and any useful details.'}/><small>{description.length}/4000</small></label>
        <div className="support-create-attachments"><label className="support-file-picker">{ar?'إرفاق صورة أو ملف':'Attach an image or file'}<input disabled={busy} type="file" multiple accept=".jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf" onChange={event=>{const selected=Array.from(event.target.files||[]);if(selected.length>3){setFormError(ar?'الحد الأقصى 3 ملفات للشكوى.':'Attach no more than 3 files to a complaint.');event.target.value='';return;}if(selected.some(file=>file.size>5*1024*1024)){setFormError(ar?'الحد الأقصى لحجم الملف 5 ميجابايت.':'Each file must be 5 MB or smaller.');event.target.value='';return;}setFormError('');setCreateFiles(selected);}}/><small>{ar?'JPG أو PNG أو WebP أو PDF — حتى 5 ميجابايت للملف، و3 ملفات للشكوى.':'JPG, PNG, WebP, or PDF — up to 5 MB each, 3 files per complaint.'}</small></label>{!!createFiles.length&&<div className="support-selected-files">{createFiles.map((file,index)=><span key={`${file.name}-${index}`}>{file.name}<button type="button" aria-label={ar?'إزالة المرفق':'Remove attachment'} disabled={busy} onClick={()=>setCreateFiles(current=>current.filter((_,i)=>i!==index))}><X size={13}/></button></span>)}</div>}</div>
      </div>
      <label className="support-check-row"><input type="checkbox" checked={requiresApproval} onChange={event=>setRequiresApproval(event.target.checked)}/><span><b>{ar?'تحتاج اعتماد مسؤول':'Requires manager approval'}</b><small>{ar?'ستبقى التذكرة معلقة حتى يعتمدها صاحب الصلاحية.':'The ticket will wait until an authorized approver reviews it.'}</small></span><ShieldCheck size={18}/></label>
      {formError&&<p className="support-inline-error" role="alert">{formError}</p>}
      <div className="support-form-actions"><button type="button" className="support-quiet-button" onClick={()=>setFormOpen(false)}>{ar?'إلغاء':'Cancel'}</button><button type="submit" className="primary" disabled={busy}><Send size={16}/>{busy?(ar?'جارٍ الإرسال...':'Sending...'):(ar?'إرسال الشكوى':'Submit ticket')}</button></div>
      </fieldset>
    </form>}

    <div className="support-toolbar card">
      <div className="support-search"><input aria-label={ar?'بحث في التذاكر':'Search tickets'} value={query} onChange={event=>setQuery(event.target.value)} placeholder={ar?'ابحث برقم SR أو عنوان التذكرة':'Search by SR number or subject'}/></div>
      {!actorBranchId&&branches.length>0&&<label className="support-filter-label">{ar?'الفرع':'Branch'}<select value={branch} onChange={event=>setBranch(event.target.value)}><option value="">{ar?'كل الفروع':'All branches'}</option>{branches.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>}
      <label className="support-filter-label">{ar?'الحالة':'Status'}<select value={statusFilter} onChange={event=>setStatusFilter(event.target.value)}><option value="">{ar?'كل الحالات':'All statuses'}</option>{statuses.map(value=><option key={value} value={value}>{statusName(value)}</option>)}</select></label>
      <label className="support-filter-label">{ar?'الأهمية':'Priority'}<select value={priorityFilter} onChange={event=>setPriorityFilter(event.target.value)}><option value="">{ar?'كل الأهميات':'All priorities'}</option>{priorities.map(value=><option key={value} value={value}>{priorityName(value)}</option>)}</select></label>
      <button type="button" className={`support-filter-toggle ${overdueOnly?'active':''}`} aria-pressed={overdueOnly} onClick={()=>setOverdueOnly(value=>!value)}>{ar?'المتأخرة':'Overdue'}</button>
      {canAssign&&<button type="button" className={`support-filter-toggle ${unassignedOnly?'active':''}`} aria-pressed={unassignedOnly} onClick={()=>setUnassignedOnly(value=>!value)}>{ar?'غير مسندة':'Unassigned'}</button>}
    </div>

    <div className="support-workspace">
      <section className="card support-list-pane" aria-label={ar?'قائمة التذاكر':'Ticket list'} aria-busy={listLoading}>
        <div className="support-section-head support-list-heading"><div><h2>{ar?'التذاكر':'Tickets'}</h2><p>{ar?`${tickets.length} تذكرة ظاهرة`:`${tickets.length} tickets shown`}</p></div><button type="button" className="support-icon-button" title={ar?'تحديث':'Refresh'} aria-label={ar?'تحديث التذاكر':'Refresh tickets'} disabled={listLoading} onClick={()=>void refreshList()}><RotateCcw size={16}/></button></div>
        {listLoading?<div className="support-state" role="status"><span className="support-spinner"/>{ar?'جارٍ تحميل التذاكر...':'Loading tickets...'}</div>:tickets.length===0?<div className="support-empty"><LifeBuoy size={25}/><b>{ar?'لا توجد تذاكر هنا':'No tickets here'}</b><span>{ar?'ابدأ بتذكرة جديدة أو غيّر عوامل البحث.':'Create a ticket or adjust the filters.'}</span></div>:<div className="support-ticket-list">{tickets.map(ticket=><button type="button" key={ticket.id} disabled={busy} aria-pressed={selectedId===ticket.id} onClick={()=>{setSelectedId(ticket.id);setActionError('');}} className={`support-ticket-row ${selectedId===ticket.id?'selected':''}`}>
          <span className="support-ticket-row-top"><b>{ticket.reference||`SR-${ticket.ticketNumber.padStart(6,'0')}`}</b><span className={`support-priority priority-${ticket.priority.toLowerCase()}`}>{priorityName(ticket.priority)}</span></span>
          <strong>{ticket.subject}</strong><span className="support-ticket-row-meta"><span className={`support-status status-${ticket.status.toLowerCase()}`}>{statusName(ticket.status)}</span><small>{ticket.branchName}</small></span>
          <span className="support-ticket-row-bottom"><small><UserRound size={13}/>{ticket.creatorName}</small><small><MessageSquare size={13}/>{ticket.messageCount||0}</small>{isOverdue(ticket)&&<small className="support-sla-late"><AlertTriangle size={12}/>{ar?'متأخرة':'Overdue'}</small>}<time>{time(ticket.updatedAt)}</time></span>
        </button>)}</div>}
      </section>

      <section className="card support-detail-pane" aria-label={ar?'تفاصيل التذكرة':'Ticket details'} aria-busy={detailLoading}>
        {actionError&&<div className="support-inline-error" role="alert">{actionError}{!detail&&<button type="button" onClick={()=>setDetailRefresh(value=>value+1)}>{ar?'إعادة فتح التذكرة':'Retry opening ticket'}</button>}</div>}
        {detailLoading?<div className="support-state" role="status"><span className="support-spinner"/>{ar?'جارٍ فتح التذكرة...':'Loading ticket...'}</div>:!detail?<div className="support-empty support-detail-empty"><Ticket size={27}/><b>{ar?'اختر تذكرة لعرض التفاصيل':'Select a ticket'}</b><span>{ar?'ستظهر هنا المحادثة والموافقات وسجل المتابعة.':'Conversation, approval, and activity history will appear here.'}</span></div>:<>
          <div className="support-detail-header"><div><div className="support-detail-ref"><span>{detail.ticket.reference||`SR-${detail.ticket.ticketNumber.padStart(6,'0')}`}</span><span className={`support-status status-${detail.ticket.status.toLowerCase()}`}>{statusName(detail.ticket.status)}</span></div><h2>{detail.ticket.subject}</h2><div className="support-detail-meta"><span>{categoryName(detail.ticket.category)}</span><i>•</i><span>{detail.ticket.branchName}</span><i>•</i><span>{detail.ticket.creatorName}</span><i>•</i><time>{time(detail.ticket.createdAt)}</time></div></div><span className={`support-priority priority-${detail.ticket.priority.toLowerCase()}`}>{priorityName(detail.ticket.priority)}</span></div>

          {detail.ticket.dueAt&&<div className={`support-sla-banner ${isOverdue(detail.ticket)?'late':''}`}><Clock3 size={17}/><span><b>{isOverdue(detail.ticket)?(ar?'تجاوز موعد الاستجابة':'Response target missed'):(ar?'موعد الاستجابة المستهدف':'Response target')}</b><small>{ar?'حتى':'Due'} {time(detail.ticket.dueAt)}{detail.ticket.firstResponseAt?` · ${ar?'أول رد بعد':'First response in'} ${responseElapsed(detail.ticket)} ${ar?'دقيقة':'min'}`:''}</small></span></div>}

          {(canManageCurrent||canAssign)&&<div className="support-controls">
            {canManageCurrent&&<label>{ar?'تغيير الحالة':'Change status'}<select disabled={busy} value={detail.ticket.status} onChange={event=>void perform({action:'status',status:event.target.value},ar?'تم تحديث حالة التذكرة وإشعار الأطراف.':'Ticket status updated and recipients notified.')}>{statuses.filter(value=>value===detail.ticket.status||canTransitionClient(detail.ticket.status,value)).map(value=><option key={value} value={value}>{statusName(value)}</option>)}</select></label>}
            {canManageCurrent&&<label>{ar?'الأهمية':'Priority'}<select disabled={busy} value={detail.ticket.priority} onChange={event=>void perform({action:'priority',priority:event.target.value},ar?'تم تحديث أهمية التذكرة.':'Ticket priority updated.')}>{priorities.map(value=><option key={value} value={value}>{priorityName(value)}</option>)}</select></label>}
            {canAssign&&<label>{ar?'المسؤول':'Assignee'}<select disabled={busy} value={currentAssignee} onChange={event=>{const value=event.target.value;setCurrentAssignee(value);void perform({action:'assign',assigneeId:value||null},ar?'تم تغيير المسؤول وإرسال إشعار.':'Assignee updated and notified.');}}><option value="">{ar?'فريق الدعم':'Support team'}</option>{agents.map(agent=><option key={agent.id} value={agent.id}>{agent.displayName}</option>)}</select></label>}
          </div>}

          {canApproveCurrent&&<div className="support-approval-box"><div><ShieldCheck size={19}/><span><b>{ar?'التذكرة تحتاج اعتمادك':'Approval required'}</b><small>{ar?'اعتمادها يفتحها للمعالجة، ورفضها يغلق الطلب.':'Approving opens it for work; rejecting closes the request.'}</small></span></div><label>{ar?'ملاحظة للمُرسل (اختياري)':'Note to requester (optional)'}<input disabled={busy} maxLength={1000} value={approvalNote} onChange={event=>setApprovalNote(event.target.value)}/></label><div className="support-approval-actions"><button type="button" className="support-danger-button" disabled={busy} onClick={()=>void perform({action:'approve',approved:false,note:approvalNote},ar?'تم رفض التذكرة وإشعار مقدمها.':'Ticket rejected and requester notified.')}><X size={15}/>{ar?'رفض':'Reject'}</button><button type="button" className="support-success-button" disabled={busy} onClick={()=>void perform({action:'approve',approved:true,note:approvalNote},ar?'تم اعتماد التذكرة وإشعار مقدمها.':'Ticket approved and requester notified.')}><Check size={15}/>{ar?'اعتماد':'Approve'}</button></div></div>}


          <div className="support-thread-heading"><h3>{ar?'المحادثة':'Conversation'}</h3><span>{detail.messages.length} {ar?'رسالة':'messages'}</span></div>
          <div className="support-message-list">{detail.messages.map(item=><article className={`support-message ${item.authorId===actorId?'mine':''} ${item.messageType==='SYSTEM'?'system':''}`} key={item.id}><div className="support-message-avatar">{item.messageType==='SYSTEM'?<ShieldCheck size={15}/>:<UserRound size={15}/>}</div><div className="support-message-body"><header><b>{item.authorName}</b><time>{time(item.createdAt)}</time></header><p>{item.message}</p>{!!item.attachments?.length&&<div className="support-attachment-list">{item.attachments.map(file=>{const url=`/api/support/${encodeURIComponent(detail.ticket.id)}/attachments/${encodeURIComponent(file.id)}`;return <div className="support-attachment" key={file.id}>{file.contentType.startsWith('image/')?<a href={`${url}?inline=1`} target="_blank" rel="noopener noreferrer"><img src={`${url}?inline=1`} alt={file.fileName} loading="lazy"/></a>:<a className="support-file-link" href={url} download>{file.fileName}</a>}<span><b>{file.fileName}</b><small>{formatFileSize(file.size,ar)} · <a href={url} download>{ar?'تنزيل':'Download'}</a></small></span></div>})}</div>}</div></article>)}</div>
          {canReply&&<form key={selectedId} className="support-reply-form" onSubmit={submitReply} aria-busy={busy}><label htmlFor="support-reply">{ar?'أضف ردًا أو تحديثًا':'Add a reply or update'}</label><select disabled={busy} className="support-template-select" aria-label={ar?'ردود جاهزة':'Quick replies'} defaultValue="" onChange={event=>{const value=event.target.value;if(value){setReply(current=>current?`${current}\n${value}`:value);event.target.value='';}}}><option value="">{ar?'إضافة رد جاهز...':'Insert a quick reply...'}</option>{replyTemplates.map((template,index)=><option key={index} value={template}>{(ar?['تأكيد الاستلام','طلب تفاصيل إضافية','إبلاغ بالتصعيد','تأكيد الحل']:['Acknowledge receipt','Request more details','Escalation update','Confirm resolution'])[index]}</option>)}</select><textarea disabled={busy} id="support-reply" maxLength={4000} rows={3} required={!replyFiles.length} value={reply} onChange={event=>setReply(event.target.value)} placeholder={ar?'اكتب ردًا واضحًا يساعد في متابعة الطلب...':'Write a clear reply to move the request forward...'}/><div className="support-upload-row"><label className="support-file-picker">{ar?'إرفاق صورة أو PDF':'Attach image or PDF'}<input disabled={busy} type="file" multiple accept=".jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf" onChange={event=>{const selected=Array.from(event.target.files||[]);if(selected.length>3){setActionError(ar?'الحد الأقصى 3 ملفات في الرسالة.':'Attach no more than 3 files per message.');event.target.value='';return;}if(selected.some(file=>file.size>5*1024*1024)){setActionError(ar?'الحد الأقصى لحجم الملف 5 ميجابايت.':'Each file must be 5 MB or smaller.');event.target.value='';return;}setActionError('');setReplyFiles(selected);}}/><small>{ar?'JPG أو PNG أو WebP أو PDF — بحد أقصى 5 ميجابايت لكل ملف و3 ملفات للرسالة.':'JPG, PNG, WebP, or PDF — max 5 MB each, 3 files per message.'}</small></label><button className="primary" disabled={busy||(!reply.trim()&&!replyFiles.length)}><Send size={15}/>{ar?'إرسال الرد':'Send reply'}</button></div>{replyFiles.length>0&&<div className="support-selected-files">{replyFiles.map((file,index)=><span key={`${file.name}-${index}`}>{file.name}<button type="button" aria-label={ar?'إزالة المرفق':'Remove attachment'} disabled={busy} onClick={()=>setReplyFiles(current=>current.filter((_,i)=>i!==index))}><X size={13}/></button></span>)}</div>}</form>}
          {!canReply&&<div className="support-readonly-note">{ar?'لا تملك صلاحية إضافة رد على هذه التذكرة.':'You do not have permission to reply to this ticket.'}</div>}
          {detail.events.length>0&&<details className="support-history"><summary>{ar?'سجل المتابعة والاعتماد':'Activity and approval history'}</summary><div>{detail.events.map(item=><p key={item.id}><Clock3 size={13}/><span><b>{eventName(item.eventType,ar)}</b> · {item.actorName}{item.nextValue?` · ${eventValue(item.nextValue,ar)}`:''}</span><time>{time(item.createdAt)}</time></p>)}</div></details>}
          {isOwner&&detail.ticket.approvalNote&&<div className="support-approval-note"><b>{ar?'ملاحظة الاعتماد':'Approval note'}</b><p>{detail.ticket.approvalNote}</p></div>}
        </>}
      </section>
    </div>
  </div>;
}

function canTransitionClient(from:SupportStatus,to:SupportStatus){
  const allowed:Record<SupportStatus,SupportStatus[]>={PENDING_APPROVAL:[],OPEN:['IN_PROGRESS','WAITING','RESOLVED'],IN_PROGRESS:['WAITING','RESOLVED'],WAITING:['IN_PROGRESS','RESOLVED'],RESOLVED:['OPEN','CLOSED'],CLOSED:['OPEN'],REJECTED:[]};
  return allowed[from]?.includes(to)||false;
}
function formatFileSize(size:number,ar:boolean){return size<1024?`${size} B`:size<1024*1024?`${(size/1024).toFixed(0)} KB`:`${(size/(1024*1024)).toFixed(1)} ${ar?'ميجابايت':'MB'}`;}
function eventName(value:string,ar:boolean){return ({CREATED:ar?'إنشاء':'Created',REPLIED:ar?'رد جديد':'Replied',STATUS_CHANGED:ar?'تغيير الحالة':'Status changed',PRIORITY_CHANGED:ar?'تغيير الأهمية':'Priority changed',ASSIGNED:ar?'إسناد':'Assigned',APPROVED:ar?'اعتماد':'Approved',REJECTED:ar?'رفض':'Rejected'} as Record<string,string>)[value]||value;}
function eventValue(value:string,ar:boolean){return ({PENDING_APPROVAL:ar?'بانتظار الاعتماد':'Pending approval',OPEN:ar?'مفتوحة':'Open',IN_PROGRESS:ar?'قيد المعالجة':'In progress',WAITING:ar?'بانتظار رد':'Waiting',RESOLVED:ar?'تم الحل':'Resolved',CLOSED:ar?'مغلقة':'Closed',REJECTED:ar?'مرفوضة':'Rejected',NORMAL:ar?'عادية':'Normal',IMPORTANT:ar?'مهمة':'Important',URGENT:ar?'عاجلة':'Urgent',CRITICAL:ar?'حرجة':'Critical'} as Record<string,string>)[value]||value;}

export default SupportCenter;
