'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { ArrowLeft, Boxes, Check, ClipboardCheck, ClipboardList, PackagePlus, RefreshCw, Search, Snowflake, Scale, Tag, Trash2, RotateCcw, ImagePlus, X, Sliders, Smartphone } from 'lucide-react';
import { serverApi, ServerApiError } from '@/lib/client-api';
import { useRequestController } from '@/lib/client/use-request-controller';
import ProductLifecycleDialog, { type ProductLifecycleResult } from '@/components/product-lifecycle-dialog';
import type { DeviceDetails } from '@/lib/domain/device-details';

type Product = Record<string, any> & { id:string; name:string; sku:string; deviceDetails?:DeviceDetails };
type Draft = Record<string, string | boolean | undefined>;
type BundleItemDraft={productId:string;quantity:string};
type Unit = { id:string; code:string; name:string; dimension:string };
type Lookups = { units:Unit[]; categories:{id:string;name:string}[]; suppliers:{id:string;name:string}[]; conversions:{fromUnitId:string;toUnitId:string;factor:string}[] };
type Props = { lang:'ar'|'en'; bootstrap:{actor:{permissions:string[]};branches:{id:string;name:string}[];selectedBranchId?:string|null}; initialCreate?:boolean; initialFilter?:'active'|'archived' };
const emptyLookups:Lookups = {units:[],categories:[],suppliers:[],conversions:[]};
const unitArabic:Record<string,string> = {kg:'كيلوجرام',g:'جرام',tonne:'طن',lb:'رطل',oz:'أوقية',pcs:'قطعة',box:'صندوق',pack:'عبوة',carton:'كرتونة',tray:'طبق',bag:'كيس',carcass:'ذبيحة','half-carcass':'نصف ذبيحة'};
const conditionLabels:Record<string,[string,string]> = {AMBIENT:['عادي (حرارة الغرفة)','Ambient / Room Temp'],FRESH:['طازج','Fresh'],CHILLED:['مبرد','Chilled'],FROZEN:['مجمد','Frozen']};

function Field({label,help,children}:{label:string;help?:string;children:ReactNode}) {
  return <label className="field"><span>{label}</span>{children}{help && <small>{help}</small>}</label>;
}

export default function ServerProducts({lang,bootstrap,initialCreate=false,initialFilter='active'}:Props) {
  const ar=lang==='ar'; const t=(arabic:string,english:string)=>ar?arabic:english;
  const can=(permission:string)=>bootstrap.actor.permissions.includes('system.admin')||bootstrap.actor.permissions.includes(permission);
  const branchId=bootstrap.selectedBranchId||bootstrap.branches[0]?.id||'';
  const [products,setProducts]=useState<Product[]>([]);
  const [lookups,setLookups]=useState<Lookups>(emptyLookups);
  const [draft,setDraft]=useState<Draft|null>(null),[search,setSearch]=useState(''),[filter,setFilter]=useState<string>(initialFilter);
  const [bundleItems,setBundleItems]=useState<BundleItemDraft[]>([]);
  const [device,setDevice]=useState<Partial<DeviceDetails>>({type:'GENERAL',condition:'NEW'});
  const [imageDataUrl,setImageDataUrl]=useState<string|null|undefined>(undefined);
  const [lifecycle,setLifecycle]=useState<{product:Product;intent:'delete'|'restore'}|null>(null);
  const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
  const initialOpened=useRef(false);
  const startRequest=useRequestController();
  const load=useCallback(async(silent = false)=>{
    const controller=startRequest();
    if (!silent) setLoading(true);
    setError('');
    try {
      const result=await serverApi<{products:Product[];lookups:Lookups}>('/api/products'+(branchId?'?branchId='+encodeURIComponent(branchId):''),{signal:controller.signal});
      if(controller.signal.aborted)return;
      setProducts(result.products);
      setLookups(result.lookups);
    } catch(cause){
      if(controller.signal.aborted)return;
      setProducts([]);setLookups(emptyLookups);
      setError(cause instanceof Error?cause.message:'Could not load products.');
    } finally{
      if(!controller.signal.aborted)setLoading(false);
    }
  },[branchId,startRequest]);
  useEffect(()=>{
    setProducts([]);setLookups(emptyLookups);
    void load();
  },[load]);
  useEffect(()=>{ setFilter(initialFilter); }, [initialFilter]);
  const unitName=(id:unknown)=>{const unit=lookups.units.find(value=>value.id===id);return unit?(ar?unitArabic[unit.code]||unit.name:unit.name):'—';};
  function conversion(from:string,to:string):string {
    if(from===to)return '1';
    const visited=new Set([from]),queue=[{id:from,factor:1}];
    for(const current of queue)for(const edge of lookups.conversions){
      const next=edge.fromUnitId===current.id?{id:edge.toUnitId,factor:current.factor*Number(edge.factor)}:edge.toUnitId===current.id?{id:edge.fromUnitId,factor:current.factor/Number(edge.factor)}:null;
      if(!next||visited.has(next.id))continue;if(next.id===to)return String(Number(next.factor.toPrecision(12)));visited.add(next.id);queue.push(next);
    }
    return '';
  }
  function fresh():Draft {
    const pcs=lookups.units.find(unit=>unit.code==='pcs')?.id||lookups.units.find(unit=>unit.dimension==='COUNT')?.id||lookups.units[0]?.id||'';
    return {sku:'',name:'',barcode:'',description:'',categoryId:'',meatType:'',cutName:'',originCountry:'',preferredSupplierId:'',inventoryUnitId:pcs,salesUnitId:pcs,purchaseUnitId:pcs,salesFactor:'1',purchaseFactor:'1',weighted:false,trackInventory:true,trackBatches:false,bundleEnabled:false,branchId,price:'',cost:'',taxRate:'0',minStock:'0',reorderLevel:'0',storageCondition:'AMBIENT',storageTempMin:'',storageTempMax:'',shelfLifeDays:'',expiryAlertDays:'7'};
  }
  const lastInitialCreate = useRef(initialCreate);
  useEffect(()=>{
    if(initialCreate && (!lastInitialCreate.current || !initialOpened.current) && lookups.units.length && can('products.create')){
      initialOpened.current=true;
      setDraft(fresh());
      setBundleItems([]);
      setDevice({type:'GENERAL',condition:'NEW'});
    }
    lastInitialCreate.current = initialCreate;
  },[initialCreate,lookups.units]);
  function open(product?:Product){
    setDevice(product?.deviceDetails||{type:'GENERAL',condition:'NEW'});
    setImageDataUrl(undefined);
    setError('');setNotice('');
    if(product){
      const next:Draft=Object.fromEntries(Object.entries(product).map(([key,value])=>[key,typeof value==='boolean'?value:String(value??'')]));
      next.branchId=branchId;next.purchaseUnitId=String(product.purchaseUnitId||product.inventoryUnitId);
      next.salesFactor=String(product.salesFactor||conversion(String(product.salesUnitId),String(product.inventoryUnitId)));
      next.purchaseFactor=String(product.purchaseFactor||conversion(String(next.purchaseUnitId),String(product.inventoryUnitId)));
      setDraft(next);
      setBundleItems(Array.isArray(product.bundleItems)?product.bundleItems.map((item:any)=>({productId:String(item.productId),quantity:String(item.quantity)})):[]);
    }else {setDraft(fresh());setBundleItems([]);}
    window.scrollTo(0, 0);
  }
  const value=(key:string)=>String(draft?.[key]??'');
  const set=(key:string,input:string|boolean)=>setDraft(current=>current?{...current,[key]:input}:null);
  const bundleEnabled=Boolean(draft?.bundleEnabled);
  const countUnit=lookups.units.find(unit=>unit.code==='pcs')||lookups.units.find(unit=>unit.dimension==='COUNT');
  const bundleCandidates=products.filter(product=>!product.archivedAt&&product.trackInventory&&!product.trackBatches&&!product.hasVariants&&!product.hasActiveRecipe&&!product.bundleEnabled&&String(product.id)!==String(draft?.id||'')&&!bundleItems.some(item=>item.productId===String(product.id)));
  function toggleBundle(enabled:boolean){
    if(!draft)return;
    const next:Draft={...draft,bundleEnabled:enabled,trackInventory:enabled?false:true,trackBatches:false,weighted:false};
    if(enabled&&countUnit&&!draft.id){next.inventoryUnitId=countUnit.id;next.salesUnitId=countUnit.id;next.purchaseUnitId=countUnit.id;next.salesFactor='1';next.purchaseFactor='1';next.storageCondition='AMBIENT';}
    setDraft(next);
    if(!enabled)setBundleItems([]);else if(!bundleItems.length)setBundleItems([{productId:'',quantity:'1'}]);
  }
  function selectUnit(key:string,id:string){
    setDraft(current=>{
      if(!current)return current;
      const next={...current,[key]:id};
      if(key==='inventoryUnitId'){
        next.salesFactor=conversion(String(next.salesUnitId),id);next.purchaseFactor=conversion(String(next.purchaseUnitId),id);
      }else next[key==='salesUnitId'?'salesFactor':'purchaseFactor']=conversion(id,String(next.inventoryUnitId));
      return next;
    });
  }
  async function save(event:FormEvent){
    event.preventDefault();if(!draft||busy)return;setBusy(true);setError('');
    try {await serverApi('/api/products',{method:draft.id?'PATCH':'POST',body:JSON.stringify({...draft,bundleEnabled:Boolean(draft.bundleEnabled),bundleItems:bundleItems.map(item=>({productId:item.productId,quantity:Number(item.quantity)})),deviceDetails:device,...(imageDataUrl!==undefined?{imageDataUrl}: {})})});setDraft(null);setBundleItems([]);setImageDataUrl(undefined);setNotice(t('تم حفظ المنتج وصورته ومواصفاته ووحداته.','Product, photo, specifications, and units saved.'));await load();window.dispatchEvent(new Event('gerges-bootstrap-refresh'));}
    catch(cause){
      if(cause instanceof ServerApiError && cause.status===409 && draft.id){
        // Keep unsaved input visible and refresh the list behind the editor.
        await load(true);
        setError(cause.message+' '+t('ارجع إلى قائمة المنتجات وحدّثها لمراجعة القيم الحالية قبل إعادة التعديل.','Refresh the product list and review the latest values before editing again.'));
      }else setError(cause instanceof Error?cause.message:'Save failed.');
    }finally{setBusy(false);}
  }
  async function chooseProductImage(file:File|null){
    if(!file)return;
    if(!['image/png','image/jpeg','image/webp'].includes(file.type)){setError(t('اختر صورة PNG أو JPEG أو WebP.','Choose a PNG, JPEG, or WebP image.'));return;}
    if(file.size>1_000_000){setError(t('حجم الصورة يجب ألا يتجاوز 1 ميجابايت.','Image must be 1 MB or smaller.'));return;}
    try {const result=await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onerror=()=>reject(new Error(t('تعذر قراءة الصورة.','Could not read the image.')));reader.onload=()=>typeof reader.result==='string'?resolve(reader.result):reject(new Error(t('تعذر قراءة الصورة.','Could not read the image.')));reader.readAsDataURL(file);});setImageDataUrl(result);setError('');}
    catch(cause){setError(cause instanceof Error?cause.message:'Image could not be read.');}
  }
  function completed(result:ProductLifecycleResult){
    setLifecycle(null);
    setNotice(result.outcome==='DELETED'?t('تم حذف المنتج نهائيًا.','Product permanently deleted.'):result.outcome==='ARCHIVED'?t('تم نقل المنتج إلى الأرشيف مع الاحتفاظ بسجلاته.','Product archived; its records are preserved.'):t('تمت استعادة المنتج. ستجده في الأصناف النشطة.','Product restored. Find it under active products.'));
    void load();window.dispatchEvent(new Event('gerges-bootstrap-refresh'));
  }
  const active=products.filter(product=>!product.archivedAt);
  // Keep the base list for bundle editing. A full first page needs a server
  // lookup as well, even if the local filter already has a partial match.
  const [matches,setMatches]=useState<Product[]>([]);
  useEffect(()=>{
    setMatches([]);
    const q=search.trim();
    if(!q||products.length<500||draft)return;
    const controller=new AbortController();
    const timer=setTimeout(()=>{
      const params=new URLSearchParams({q});
      if(branchId)params.set('branchId',branchId);
      serverApi<{products:Product[]}>('/api/products?'+params,{signal:controller.signal})
        .then(data=>{if(!controller.signal.aborted)setMatches(data.products);})
        .catch(cause=>{if(!controller.signal.aborted)setError(cause.message);});
    },200);
    return ()=>{clearTimeout(timer);controller.abort();};
  },[search,products,branchId,Boolean(draft)]);
  const catalogRows=matches.length ? Array.from(new Map([...products,...matches].map(row=>[row.id,row])).values()) : products;
  const visible=catalogRows.filter(product=>filter==='archived'?Boolean(product.archivedAt):!product.archivedAt).filter(product=>filter!=='phones'||product.deviceDetails?.type==='PHONE').filter(product=>filter!=='expiry'||Number(product.expiredQuantity)>0||Number(product.expiringQuantity)>0).filter(product=>`${product.name} ${product.sku} ${product.barcode||''} ${product.cutName||''} ${product.meatType||''} ${Object.values(product.deviceDetails||{}).join(' ')}`.toLowerCase().includes(search.trim().toLowerCase()));
  const money=(amount:unknown)=>Number(amount||0).toLocaleString(ar?'ar-EG':'en-EG',{style:'currency',currency:'EGP',maximumFractionDigits:2});
  const goBatches=()=>window.dispatchEvent(new CustomEvent('gerges-go',{detail:'inventory-batches'}));
  const input=(key:string,type='text',extra:Record<string,unknown>={})=><input type={type} value={value(key)} onChange={event=>set(key,event.target.value)} {...extra}/>;
  const select=(key:string,options:{id:string;name:string}[],placeholder=t('بدون تحديد','Not specified'))=><select value={value(key)} onChange={event=>set(key,event.target.value)}><option value="">{placeholder}</option>{options.map(option=><option key={option.id} value={option.id}>{option.name}</option>)}</select>;
  const numberField=(key:string,label:string,help?:string,min=0,max?:number)=><Field label={label} help={help}>{input(key,'number',{min,max,step:'any'})}</Field>;
  function exportCsv(){
    const headers=['SKU','Name','Brand','Condition','Storage','Price','Stock','Expiry'];
    const cell=(v:unknown)=>'"'+String(v??'').replace(/^(?:[\t\r\n\v\f ]*[=+\-@]|[\t\r\n])/,"'$&").replaceAll('"','""')+'"';
    const csv=[headers,...visible.map(row=>[row.sku,row.name,row.deviceDetails?.brand||row.cutName||'',row.deviceDetails?.condition||'',row.storageCondition,row.price,row.stock,row.nextExpiry].map(cell))].join('\r\n');
    const url=URL.createObjectURL(new Blob(['\uFEFF',csv],{type:'text/csv;charset=utf-8'}));const link=document.createElement('a');link.href=url;link.download='products.csv';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  return <div className="page product-workspace">
    <div className="page-title"><div><span className="eyebrow">{t('المخزن / دليل الأصناف','WAREHOUSE / PRODUCT CATALOG')}</span><h1>{draft?(draft.id?t('تعديل المنتج','Edit product'):t('إضافة منتج جديد','Add a product')):t('المنتجات والأصناف','Products & Catalog')}</h1><p>{t('بيانات الصنف، المواصفات والخصائص، التسعير، وحدات البيع والمخزون في مكان واحد.','Product details, specifications, pricing, sales and inventory units in one place.')}</p></div><div className="page-actions"><a className="page-action-link" href="/operations?tab=inspections" target="_blank" rel="noopener noreferrer"><ClipboardCheck size={17} aria-hidden="true"/><span>{t('فحص وضمان الأجهزة','Device inspection & warranty')}</span></a>{draft?<button disabled={busy} onClick={()=>setDraft(null)}><ArrowLeft size={17}/>{t('قائمة المنتجات','Product list')}</button>:<><button disabled={loading||busy} onClick={()=>void load()}><RefreshCw size={16}/>{t('تحديث','Refresh')}</button><button disabled={loading||!visible.length} onClick={exportCsv}>{t('تصدير CSV','Export CSV')}</button>{can('products.create')&&<button className="primary" disabled={loading} onClick={()=>open()}><PackagePlus size={17}/>{t('إضافة منتج','Add product')}</button>}</>}</div></div>
    {error&&<div className="server-error" role="alert">{error}</div>}{notice&&<div className="server-success" role="status">{notice}</div>}
    {lifecycle&&<ProductLifecycleDialog key={lifecycle.product.id+':'+lifecycle.intent} {...lifecycle} lang={lang} onClose={()=>setLifecycle(null)} onCompleted={completed}/>}
    {draft?<form onSubmit={save} className="product-editor"><fieldset disabled={busy} className="product-editor-main">
      <section className="card product-section"><div className="product-section-heading"><span><PackagePlus size={20}/></span><div><h2>{t('بيانات المنتج الأساسية','Product identity')}</h2><p>{t('عرّف الصنف والمعلومات الأساسية لتسهيل البحث عنه وبيعه.','Basic item information for easy search, identification and selling.')}</p></div></div><div className="form-grid">
        <Field label={t('اسم المنتج *','Product name *')}>{input('name','text',{required:true,maxLength:200,placeholder:t('مثال: هاتف iPhone 14 Pro، قميص أكسفورد، ساعة يد...','e.g. iPhone 14 Pro, Oxford shirt, Watch...')})}</Field>
        <Field label={t('كود الصنف (SKU) *','SKU *')}>{input('sku','text',{required:true,maxLength:64,dir:'ltr',placeholder:'PRD-001'})}</Field>
        <Field label={t('التصنيف','Category')}>{select('categoryId',lookups.categories)}</Field>
        <Field label={t('الباركود الرئيسي','Primary barcode')}>{input('barcode','text',{maxLength:120,dir:'ltr',placeholder:t('امسح أو اكتب الباركود','Scan or enter barcode')})}</Field>
        <Field label={t('الماركة / البراند','Brand')}><input maxLength={100} placeholder={t('مثال: Apple, Samsung, Zara...','e.g. Apple, Samsung, Zara...')} value={device.brand||''} onChange={e=>setDevice({...device,brand:e.target.value})}/></Field>
        <Field label={t('الموديل / الطراز','Model')}><input maxLength={100} placeholder={t('مثال: 14 Pro, Galaxy S23, Slim...','e.g. 14 Pro, Galaxy S23, Slim...')} value={device.model||''} onChange={e=>setDevice({...device,model:e.target.value})}/></Field>
        <Field label={t('اللون','Color')}><input maxLength={60} placeholder={t('مثال: أسود، أزرق، أبيض، فضي...','e.g. Black, Blue, White, Silver...')} value={device.color||''} onChange={e=>setDevice({...device,color:e.target.value})}/></Field>
        <Field label={t('حالة الصنف','Condition')}><select value={device.condition||'NEW'} onChange={e=>setDevice({...device,condition:e.target.value as 'NEW'|'USED'})}><option value="NEW">{t('جديد (New)','New')}</option><option value="USED">{t('مستعمل / مجدد (Used)','Used / Refurbished')}</option></select></Field>
        <Field label={t('الضمان بالأشهر','Warranty (Months)')}><input type="number" min={0} max={120} step={1} placeholder={t('مثال: 12 أو 24 شهرًا','e.g. 12 or 24 months')} value={device.warrantyMonths??''} onChange={e=>setDevice({...device,warrantyMonths:e.target.value===''?null:Number(e.target.value)})}/></Field>
        <Field label={t('السعة التخزينية (GB) إن وجدت','Storage capacity (GB)')}><input type="number" min={0} max={32768} step={1} placeholder={t('مثال: 128 أو 256 أو 512','e.g. 128, 256, 512')} value={device.storageGb??''} onChange={e=>setDevice({...device,storageGb:e.target.value===''?null:Number(e.target.value)})}/></Field>
        <Field label={t('بلد المنشأ','Country of origin')}>{input('originCountry','text',{maxLength:100,placeholder:t('مثال: مصر، الصين، فيتنام...','e.g. Egypt, China, Vietnam...')})}</Field>
        <Field label={t('المورد المفضل','Preferred supplier')}>{select('preferredSupplierId',lookups.suppliers)}</Field>
      </div><Field label={t('وصف وملاحظات المنتج','Description & product notes')}><textarea rows={3} maxLength={2000} placeholder={t('تفاصيل إضافية عن المنتج، مميزاته وملاحظات الاستخدام...','Additional notes, description and features...')} value={value('description')} onChange={event=>set('description',event.target.value)}/></Field></section>
      <section className="card product-section"><div className="product-section-heading"><span><Sliders size={20}/></span><div><h2>{t('المواصفات والخصائص الإضافية','Custom specifications & attributes')}</h2><p>{t('أضف أي مواصفات تناسب نشاطك مثل: المقاس، الخامة، منفذ الشحن، المعالج، سعة البطارية، الأبعاد...','Add any custom attributes suitable for your store, e.g., Size, Material, Port, Processor, Battery, Dimensions...')}</p></div></div>
        <div className="product-attributes">
          {(device.attributes||[]).map((attribute,index)=><div className="product-attribute-row" key={index}><Field label={t('اسم المواصفة / الخاصية','Attribute name')}><input maxLength={60} placeholder={t('مثال: المقاس، الخامة، المعالج...','e.g. Size, Material, Processor...')} value={attribute.name} onChange={event=>setDevice(current=>({...current,attributes:(current.attributes||[]).map((item,i)=>i===index?{...item,name:event.target.value}:item)}))}/></Field><Field label={t('القيمة','Value')}><input maxLength={200} placeholder={t('مثال: XL، قطن 100%، Type-C...','e.g. XL, 100% Cotton, Type-C...')} value={attribute.value} onChange={event=>setDevice(current=>({...current,attributes:(current.attributes||[]).map((item,i)=>i===index?{...item,value:event.target.value}:item)}))}/></Field><button type="button" className="product-attribute-remove" aria-label={t('حذف المواصفة','Remove specification')} onClick={()=>setDevice(current=>({...current,attributes:(current.attributes||[]).filter((_,i)=>i!==index)}))}><X size={16}/></button></div>)}
          <div className="page-actions"><button type="button" disabled={(device.attributes||[]).length>=20} onClick={()=>setDevice(current=>({...current,attributes:[...(current.attributes||[]),{name:'',value:''}]}))}><PackagePlus size={16}/>{t('إضافة خاصية جديدة','+ Add attribute')}</button></div>
        </div>
      </section>
      <section className="card product-section"><div className="product-section-heading"><span><ImagePlus size={20}/></span><div><h2>{t('صورة المنتج','Product photo')}</h2><p>{t('تُحفظ الصورة بصيغة محسنة وتظهر في نقطة البيع وقائمة المنتجات.','The optimized image is saved and shown in POS and the product list.')}</p></div></div><div className="product-image-editor">
        <div className="product-image-preview">{imageDataUrl!==null&&(imageDataUrl||draft.id&&draft.hasImage)?<img src={imageDataUrl||`/api/products/${String(draft.id)}/image`} alt={t('معاينة صورة المنتج','Product image preview')}/>:<ImagePlus size={28}/>}</div>
        <div className="product-image-controls"><label className="file-picker">{t('اختيار صورة','Choose image')}<input type="file" accept="image/png,image/jpeg,image/webp" onChange={event=>{void chooseProductImage(event.target.files?.[0]||null);event.target.value='';}}/></label>{(imageDataUrl||draft.hasImage)&&<button type="button" onClick={()=>setImageDataUrl(null)}>{t('إزالة الصورة','Remove image')}</button>}<small>{t('PNG أو JPEG أو WebP، بحد أقصى 1 ميجابايت.','PNG, JPEG, or WebP, up to 1 MB.')}</small></div>
      </div></section>
      <section className="card product-section"><div className="product-section-heading"><span><Smartphone size={20}/></span><div><h2>{t('تتبع الأجهزة الذكية والسيريال / IMEI (اختياري)','Smart device & Serial / IMEI tracking (Optional)')}</h2><p>{t('للأجهزة الإلكترونية والهواتف الذكية التي تتطلب تتبع سيريال أو IMEI فريد لكل قطعة.','For electronic devices and phones requiring unique serial or IMEI tracking.')}</p></div></div><div className="form-grid">
        <Field label={t('تصنيف الصنف','Product classification')}><select value={device.type||'GENERAL'} onChange={e=>{const type=e.target.value as DeviceDetails['type'];setDevice({...device,type});if(!draft.id&&type!=='GENERAL'){const pcs=lookups.units.find(u=>u.code==='pcs')?.id||lookups.units.find(u=>u.dimension==='COUNT')?.id;if(pcs)setDraft({...draft,inventoryUnitId:pcs,salesUnitId:pcs,purchaseUnitId:pcs,weighted:false,trackBatches:false,trackInventory:true,storageCondition:'AMBIENT'});}}}><option value="GENERAL">{t('منتج عام / ملابس / إكسسوارات / بضائع','General product / Apparel / Accessories')}</option><option value="PHONE">{t('هاتف ذكي / جوال (Phone)','Smartphone / Mobile')}</option><option value="DEVICE">{t('جهاز إلكتروني / كمبيوتر (Device)','Electronic device / Computer')}</option></select></Field>
        {(['serial','imei1','imei2'] as const).map(key=><Field key={key} label={key==='serial'?t('رقم السيريال (Serial)','Serial number'):key==='imei1'?'IMEI 1':'IMEI 2'}><input dir="ltr" maxLength={key==='serial'?100:15} pattern={key==='serial'?undefined:'[0-9]{15}'} placeholder={key==='serial'?t('اختياري: Serial Number','Optional: Serial'):'15 رقمًا'} value={device[key]||''} onChange={e=>setDevice({...device,[key]:e.target.value})}/></Field>)}
        {device.type!=='GENERAL'&&<><Field label={t('الذاكرة العشوائية الرام (GB)','RAM (GB)')}><input type="number" min={0} max={1024} step={1} placeholder={t('مثال: 4, 8, 16...','e.g. 4, 8, 16...')} value={device.ramGb??''} onChange={e=>setDevice({...device,ramGb:e.target.value===''?null:Number(e.target.value)})}/></Field><Field label={t('صحة البطارية % (إن وجدت)','Battery Health %')}><input type="number" min={0} max={100} step={1} placeholder={t('مثال: 95','e.g. 95')} value={device.batteryHealth??''} onChange={e=>setDevice({...device,batteryHealth:e.target.value===''?null:Number(e.target.value)})}/></Field><Field label={t('الملحقات والحالة الظاهرية','Accessories & condition notes')}><input maxLength={1000} placeholder={t('مثال: كرتونة أصلية، شاحن أصلي، بدون خدوش...','e.g. Original box, fast charger, no scratches...')} value={device.accessories||''} onChange={e=>setDevice({...device,accessories:e.target.value})}/></Field></>}
      </div><p className="product-help">{t('كل سيريال أو IMEI يخص جهازًا واحدًا بكود صنف مستقل. الأرقام لا تتغير بعد تسجيل حركة مخزنية أو طلب.','Each serial or IMEI identifies one device with its own SKU. Identifiers lock after movements or orders.')}</p></section>
      <section className="card product-section"><div className="product-section-heading"><span><Boxes size={20}/></span><div><h2>{t('عرض مجمّع / باقة','Bundle offer')}</h2><p>{t('سجّل الباقة كصنف واحد بسعر نهائي، وحدد الجهاز ومحتويات العرض. المخزون يُخصم من الأصناف المكوّنة.','Sell one offer SKU at its final price. Choose the device and included items; stock is deducted from each component.')}</p></div></div>
        <label className="product-toggle"><input type="checkbox" checked={bundleEnabled} disabled={Boolean(draft.id)&&!bundleEnabled} onChange={event=>toggleBundle(event.target.checked)}/><span><b>{t('هذا المنتج باقة لها مكونات','This product is a component bundle')}</b><small>{Boolean(draft.id)&&!bundleEnabled?t('لتحويل صنف موجود إلى باقة، أنشئ صنف باقة جديدًا لحماية حركة مخزونه السابقة.','Create a new bundle SKU instead of converting an existing stock item.') : t('سعر البيع هنا هو سعر العرض كاملًا، وليس مجموع أسعار المكونات.','The selling price is the offer total, not the sum of component prices.')}</small></span></label>
        {bundleEnabled&&<div className="product-attributes"><div className="product-section-heading"><span><ClipboardList size={18}/></span><div><h3>{t('محتويات العرض وكمياتها','Offer contents and quantities')}</h3><p>{t('أضف الجهاز نفسه ثم الإضافات المرفقة به. كل كمية محسوبة بوحدة مخزون الصنف.','Add the device itself and each included accessory. Quantities use the component stock unit.')}</p></div></div>
          {bundleItems.map((item,index)=>{const selected=products.find(product=>String(product.id)===item.productId);const options=products.filter(product=>bundleCandidates.some(candidate=>String(candidate.id)===String(product.id))||String(product.id)===item.productId);const serialized=Boolean(selected?.deviceDetails?.serial||selected?.deviceDetails?.imei1||selected?.deviceDetails?.imei2);return <div className="product-attribute-row" key={index}>
            <Field label={t('الصنف المكوّن','Component')}><select required value={item.productId} onChange={event=>setBundleItems(current=>current.map((line,i)=>i===index?{...line,productId:event.target.value,quantity:products.find(product=>String(product.id)===event.target.value)?.deviceDetails?.serial||products.find(product=>String(product.id)===event.target.value)?.deviceDetails?.imei1?'1':line.quantity}:line))}><option value="">{t('اختر منتجًا مخزنيًا','Choose a stock product')}</option>{options.map(product=><option key={product.id} value={product.id}>{product.name} · {product.sku} · {t('متاح','available')} {Number(product.stock||0).toLocaleString(ar?'ar-EG':'en-EG')} {unitName(product.inventoryUnitId)}</option>)}</select></Field>
            <Field label={t('الكمية داخل باقة واحدة','Quantity per bundle')} help={serialized?t('جهاز بسيريال أو IMEI: قطعة واحدة فقط. سيُطلب مسح هويته عند البيع والمرتجع.','Serialized device: one piece only. Its serial or IMEI is scanned at sale and return.'):`${t('وحدة الصنف','Component unit')}: ${unitName(selected?.inventoryUnitId)}`}><input type="number" min={serialized?1:0.000001} step={serialized?1:'any'} max={1000000} required disabled={serialized} value={item.quantity} onChange={event=>setBundleItems(current=>current.map((line,i)=>i===index?{...line,quantity:event.target.value}:line))}/></Field>
            {selected&&<small className="product-help">{t('المتاح حاليًا','Currently available')}: {Number(selected.stock||0).toLocaleString(ar?'ar-EG':'en-EG')} {unitName(selected.inventoryUnitId)}</small>}
            <button type="button" className="product-attribute-remove" aria-label={t('حذف مكون العرض','Remove bundle component')} onClick={()=>setBundleItems(current=>current.filter((_,i)=>i!==index))}><X size={16}/></button>
          </div>})}
          <div className="page-actions"><button type="button" disabled={bundleItems.length>=30||!bundleCandidates.length} onClick={()=>setBundleItems(current=>[...current,{productId:'',quantity:'1'}])}><PackagePlus size={16}/>{t('إضافة مكوّن','Add component')}</button><span className="muted">{t('مخزون الباقة يعرض عدد العروض الممكن تكوينها من أقل مكوّن متاح.','Bundle availability is limited by the component with the lowest stock.')}</span></div>
        </div>}
      </section>
      <section className="card product-section"><div className="product-section-heading"><span><Scale size={20}/></span><div><h2>{t('الوحدات والقياس','Units & measurement')}</h2><p>{t('المعامل = كمية وحدة المخزون الموجودة داخل عبوة واحدة من هذا المنتج.','The factor is the inventory quantity contained in one unit of this product.')}</p></div></div>
        <label className="product-toggle"><input type="checkbox" disabled={bundleEnabled} checked={Boolean(draft.weighted)} onChange={event=>set('weighted',event.target.checked)}/><span><b>{t('البيع بالوزن الفعلي','Sell by actual weight')}</b><small>{t('للمنتجات التي توزن بميزان (مثل الكيلو أو الجرام) وأدخل الوزن المقاس في كل عملية.','For products sold by weight scale. Enter measured weight per sale.')}</small></span></label>
        <div className="form-grid">{[['inventoryUnitId',t('وحدة المخزون الأساسية *','Inventory unit *')],['salesUnitId',t('وحدة البيع *','Sales unit *')],['purchaseUnitId',t('وحدة الشراء *','Purchase unit *')]].map(([key,label])=><Field label={label} key={key}><select required value={value(key)} disabled={bundleEnabled||Boolean(draft.id)&&key!=='purchaseUnitId'} onChange={event=>selectUnit(key,event.target.value)}>{lookups.units.map(unit=><option key={unit.id} value={unit.id}>{ar?unitArabic[unit.code]||unit.name:unit.name} · {unit.code}</option>)}</select></Field>)}</div>
        <div className="form-grid product-conversions">{value('salesUnitId')!==value('inventoryUnitId')&&<Field label={t('محتوى وحدة البيع *','Sales unit contents *')} help={`1 ${unitName(value('salesUnitId'))} = ${value('salesFactor')||'…'} ${unitName(value('inventoryUnitId'))}`}>{input('salesFactor','number',{required:true,min:0.000000001,step:'any'})}</Field>}{value('purchaseUnitId')!==value('inventoryUnitId')&&<Field label={t('محتوى وحدة الشراء *','Purchase unit contents *')} help={`1 ${unitName(value('purchaseUnitId'))} = ${value('purchaseFactor')||'…'} ${unitName(value('inventoryUnitId'))}`}>{input('purchaseFactor','number',{required:true,min:0.000000001,step:'any'})}</Field>}</div>
        <p className="product-help">{t('للأصناف ذات الوزن المتغير: سجّل الاستلام بالوزن الفعلي المقاس. استخدم معامل العبوة فقط عندما يكون محتوى الصندوق ثابتًا.','For variable-weight items, receive the actual measured weight. Use a pack factor only when pack contents are fixed.')}{draft.id&&' '+t('وحدتا المخزون والبيع ثابتتان لحماية الحركات السابقة.','Inventory and sales units are locked to protect existing transactions.')}</p>
      </section>
      <section className="card product-section"><div className="product-section-heading"><span><Tag size={20}/></span><div><h2>{t('التسعير والحدود','Pricing & stock levels')}</h2><p>{t('السعر والتكلفة لكل وحدة بيع، وحدود المخزون بوحدته الأساسية.','Price and cost are per sales unit; stock thresholds use the inventory unit.')}</p></div></div><div className="form-grid">
        <Field label={t('فرع السعر *','Price branch *')}><select required value={value('branchId')} onChange={event=>set('branchId',event.target.value)}>{bootstrap.branches.map(branch=><option key={branch.id} value={branch.id}>{branch.name}</option>)}</select></Field>
        <Field label={`${t('سعر البيع *','Selling price *')} / ${unitName(value('salesUnitId'))}`}>{input('price','number',{required:true,min:0,step:0.01})}</Field>
        <Field label={`${t('التكلفة المرجعية *','Reference cost *')} / ${unitName(value('salesUnitId'))}`}>{input('cost','number',{required:true,min:0,step:0.01})}</Field>
        {numberField('taxRate',t('الضريبة %','Tax %'),undefined,0,100)}
        {numberField('minStock',t('الحد الأدنى للمخزون','Minimum stock'),unitName(value('inventoryUnitId')))}
        {numberField('reorderLevel',t('حد إعادة الطلب','Reorder threshold'),unitName(value('inventoryUnitId')))}
      </div></section>
      <section className="card product-section"><div className="product-section-heading"><span><Snowflake size={20}/></span><div><h2>{t('التخزين والتشغيلات والصلاحية','Storage, lots & expiry')}</h2><p>{t('حدد مواصفات المورد؛ تاريخ الانتهاء الفعلي يسجل لكل تشغيلة عند الاستلام.','Record supplier specifications; actual expiry is entered for each received lot.')}</p></div></div>
        <div className="product-toggle-grid"><label className="product-toggle"><input type="checkbox" disabled={bundleEnabled} checked={Boolean(draft.trackInventory)} onChange={event=>setDraft(current=>current?{...current,trackInventory:event.target.checked,trackBatches:event.target.checked?current.trackBatches:false}:null)}/><span><b>{t('متابعة رصيد المخزون','Track inventory')}</b><small>{bundleEnabled?t('الباقة لا تملك رصيدًا مستقلًا؛ رصيدها محسوب من محتوياتها.','Bundles have no separate stock; availability comes from their contents.'):t('تسجيل الكميات والاستلام والصرف','Track receiving, issues and availability')}</small></span></label><label className="product-toggle"><input type="checkbox" disabled={bundleEnabled||!draft.trackInventory} checked={Boolean(draft.trackBatches)} onChange={event=>set('trackBatches',event.target.checked)}/><span><b>{t('تتبع التشغيلات والصلاحية','Track lots and expiry')}</b><small>{t('صرف الأقرب انتهاءً ومنع بيع التشغيلات المنتهية','Use earliest expiry first; block expired lots from sale')}</small></span></label></div>
        <div className="form-grid"><Field label={t('حالة التخزين','Storage condition')}><select value={value('storageCondition')} onChange={event=>set('storageCondition',event.target.value)}>{Object.entries(conditionLabels).map(([id,label])=><option key={id} value={id}>{label[ar?0:1]}</option>)}</select></Field>{numberField('shelfLifeDays',t('العمر التخزيني المرجعي بالأيام','Reference shelf life in days'),t('معلومة مرجعية حسب المورد، لا تستبدل تاريخ التشغيلة.','Supplier reference; does not replace lot expiry.'),1,3650)}{numberField('expiryAlertDays',t('تنبيه قبل الانتهاء بأيام','Expiry warning lead time'),undefined,0,365)}{numberField('storageTempMin',t('أقل حرارة تخزين °م','Minimum storage °C'),undefined,-100,100)}{numberField('storageTempMax',t('أعلى حرارة تخزين °م','Maximum storage °C'),undefined,-100,100)}</div>
      </section>
    </fieldset><aside className="product-editor-summary"><div className="card"><span className="eyebrow">{t('ملخص المنتج','PRODUCT SUMMARY')}</span><h2>{value('name')||t('منتج جديد','New product')}</h2><p>{value('sku')||'—'}</p><dl><div><dt>{t('البيع','Sale')}</dt><dd>{money(value('price'))} / {unitName(value('salesUnitId'))}</dd></div><div><dt>{t('شامل الضريبة','Including tax')}</dt><dd>{money(Number(value('price'))*(1+Number(value('taxRate'))/100))}</dd></div><div><dt>{t('هامش قبل الضريبة','Margin before tax')}</dt><dd>{Number(value('price'))>0?((Number(value('price'))-Number(value('cost')))/Number(value('price'))*100).toFixed(1):'0'}%</dd></div><div><dt>{t('المخزون','Stock')}</dt><dd>{unitName(value('inventoryUnitId'))}</dd></div><div><dt>{t('التشغيلات','Lots')}</dt><dd>{draft.trackBatches?t('مفعّلة','Enabled'):t('غير مفعّلة','Disabled')}</dd></div></dl><button className="primary" disabled={busy}><Check size={17}/>{busy?t('جارٍ الحفظ…','Saving…'):t('حفظ المنتج','Save product')}</button><button type="button" disabled={busy} onClick={()=>setDraft(null)}>{t('إلغاء','Cancel')}</button><small>{t('إضافة المنتج لا تضيف كمية؛ سجل الرصيد من الاستلام أو التشغيلات.','Creating a product adds no stock; use receiving or lots to record quantities.')}</small></div></aside></form>:<>
      <div className="report-kpis"><div className="card"><span>{t('أصناف نشطة','Active products')}</span><strong>{active.length}</strong></div><div className="card"><span>{t('تباع بالوزن','Sold by weight')}</span><strong>{active.filter(row=>row.weighted).length}</strong></div><div className="card"><span>{t('تتبع التشغيلات','Lot tracked')}</span><strong>{active.filter(row=>row.trackBatches).length}</strong></div><div className="card"><span>{t('صلاحية تحتاج متابعة','Expiry needs attention')}</span><strong>{active.filter(row=>Number(row.expiredQuantity)>0||Number(row.expiringQuantity)>0).length}</strong></div></div>
      <section className="card product-catalog"><div className="product-catalog-toolbar"><label className="search-box"><Search size={18}/><input aria-label={t('بحث عن منتج','Search products')} placeholder={t('اسم، كود، باركود، ماركة…','Name, SKU, barcode, brand…')} value={search} onChange={event=>setSearch(event.target.value)}/></label><select aria-label={t('فلتر المنتجات','Product filter')} value={filter} onChange={event=>setFilter(event.target.value)}><option value="active">{t('الأصناف النشطة','Active products')}</option><option value="phones">{t("\u0627\u0644\u062a\u0644\u064a\u0641\u0648\u0646\u0627\u062a","Phones")}</option><option value="expiry">{t('صلاحية تحتاج متابعة','Expiry alerts')}</option><option value="archived">{t('الأرشيف','Archived')}</option></select>{can('inventory.view')&&<button onClick={goBatches}><Boxes size={16}/>{t('التشغيلات والاستلام','Lots & receiving')}</button>}</div>
      {loading?<p role="status" className="product-empty">{t('جارٍ تحميل الأصناف…','Loading products…')}</p>:visible.length?<div className="table-wrap"><table><thead><tr>{[t('المنتج','Product'),t('التخزين','Storage'),t('سعر البيع','Sale price'),t('المتاح','Available'),t('الصلاحية','Expiry'),t('الإجراءات','Actions')].map(label=><th key={label}>{label}</th>)}</tr></thead><tbody>{visible.map(product=><tr key={product.id}><td><div className="product-table-identity">{product.hasImage&&<img src={`/api/products/${product.id}/image`} alt="" loading="lazy"/>}<div><b>{product.name} {product.bundleEnabled&&<span className="status">{t('باقة','Bundle')}</span>}</b><small className="product-table-sub">{product.sku}{product.deviceDetails?.brand?' · '+product.deviceDetails.brand:(product.cutName?' · '+product.cutName:'')}</small>{product.bundleEnabled&&<small className="product-table-sub">{t('المحتويات','Includes')}: {product.bundleItems?.map((item:any)=>item.name+' × '+item.quantity+' '+item.unitName).join(' · ')}</small>}{product.deviceDetails&&<small className="product-table-sub">{[product.deviceDetails.brand,product.deviceDetails.model,product.deviceDetails.color,product.deviceDetails.storageGb?`${product.deviceDetails.storageGb} GB`:null,product.deviceDetails.ramGb?`${product.deviceDetails.ramGb} GB RAM`:null].filter(Boolean).join(' · ')}</small>}{product.deviceDetails?.attributes?.length ? <small className="product-table-sub">{product.deviceDetails?.attributes?.map(attribute=>`${attribute.name}: ${attribute.value}`).join(' · ')}</small> : null}</div></div></td><td><span className="status">{conditionLabels[String(product.storageCondition)]?.[ar?0:1]||'—'}</span>{product.weighted&&<small className="product-table-sub">{t('وزن فعلي','Actual weight')}</small>}</td><td><b>{money(product.price)}</b><small className="product-table-sub">{unitName(product.salesUnitId)}</small></td><td>{Number(product.stock||0).toLocaleString(ar?'ar-EG':'en-EG')}<small className="product-table-sub">{unitName(product.inventoryUnitId)}</small></td><td>{Number(product.expiredQuantity)>0?<span className="status off">{t('تشغيلات منتهية','Expired lots')}</span>:Number(product.expiringQuantity)>0?<span className="status warn">{t('قرب الانتهاء','Expiring soon')}</span>:<span className="muted">{product.nextExpiry||'—'}</span>}</td><td><div className="page-actions">{can('products.edit')&&!product.archivedAt&&<button onClick={()=>open(product)}>{t('تعديل','Edit')}</button>}{can('products.archive')&&<>{Boolean(product.archivedAt)&&<button disabled={busy} onClick={()=>setLifecycle({product,intent:'restore'})}><RotateCcw size={16}/>{t('استعادة','Restore')}</button>}<button className="product-delete-action" disabled={busy} onClick={()=>setLifecycle({product,intent:'delete'})} aria-label={t('حذف المنتج','Delete product')+' '+product.name}><Trash2 size={16}/>{t('حذف','Delete')}</button></>}</div></td></tr>)}</tbody></table></div>:<div className="product-empty"><PackagePlus size={32}/><h3>{t('لا توجد أصناف مطابقة','No matching products')}</h3><p>{t('غيّر البحث أو أضف صنفًا جديدًا للبدء.','Change your search or add a product to get started.')}</p></div>}</section>
    </>}
  </div>;
}
