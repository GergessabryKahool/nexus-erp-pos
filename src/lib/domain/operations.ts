import { query,transaction } from '@/lib/server/db';
import { assertActorBranch,AuthorizationError,type Actor } from '@/lib/server/auth';
import { requiredString,requiredUuid } from '@/lib/server/http';
import { idempotentOperation } from './requests';
import { nonNegativeNumber } from './validation';
import { commissionState,issueWarranty,matchDevice } from './operations-rules';
import { amount,moveDrawer,postJournal } from './ledger';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { reviewInput } from '@/lib/device-review';

const tabs={inspections:'devices.inspect',verification:'devices.inspect',service:'devices.service',alerts:'online.view',rates:'online.shipping',commissions:'online.commissions'} as const;
export function operationAccess(actor:Actor,permission:string){if(!actor.permissions.includes('system.admin')&&!actor.permissions.includes(permission))throw new AuthorizationError('لا تملك صلاحية هذه الأداة.');}
function note(value:unknown,max=2000){const s=requiredString(value,'الملاحظات');if(s.length>max)throw new Error('VALIDATION:الملاحظات أطول من المسموح.');return s;}
function number(value:unknown,max=1e7){const n=nonNegativeNumber(value,'القيمة');if(n>max)throw new Error('VALIDATION:القيمة أكبر من المسموح.');return amount(n);}
const branchOf=(actor:Actor,value:unknown)=>{const id=requiredUuid(value||actor.branchId,'الفرع');assertActorBranch(actor,id);return id;};

export async function operationsData(actor:Actor,params:URLSearchParams){
 const tab=params.get('tab')||'alerts';if(!Object.hasOwn(tabs,tab))throw new Error('VALIDATION:أداة غير صحيحة.');operationAccess(actor,tabs[tab as keyof typeof tabs]);
 const branches=(await query("SELECT id,name FROM branches WHERE active AND ($1::uuid IS NULL OR id=$1) ORDER BY (code='MAIN') DESC,name",[actor.branchId])).rows;
 const branchId=branchOf(actor,params.get('branchId')||branches[0]?.id);
 const q=(params.get('q')||'').trim().slice(0,100);
 const common={branches,branchId,permissions:actor.permissions};
 if(tab==='inspections'||tab==='verification'){
  const products=(await query("SELECT p.id,p.name,p.sku,p.device_details FROM products p WHERE p.archived_at IS NULL AND p.device_details->>'type' IN ('PHONE','DEVICE') AND (p.name ILIKE '%'||$1||'%' OR p.sku ILIKE '%'||$1||'%' OR p.device_details->>'serial'=$1 OR p.device_details->>'imei1'=$1 OR p.device_details->>'imei2'=$1) AND ($2::boolean OR p.created_by=$4 OR EXISTS(SELECT 1 FROM inventory_balances b JOIN warehouses w ON w.id=b.warehouse_id WHERE b.product_id=p.id AND w.branch_id=$3 AND b.quantity>0)) ORDER BY p.name LIMIT 100",[q,!actor.branchId,branchId,actor.id])).rows;
  if(tab==='verification')return {...common,products,automaticCheckConfigured:false,rows:(await query(`SELECT r.*,p.name,p.sku,u.display_name AS reviewer FROM device_external_reviews r JOIN products p ON p.id=r.product_id JOIN users u ON u.id=r.created_by WHERE r.branch_id=$1 AND (p.name ILIKE '%'||$2||'%' OR p.sku ILIKE '%'||$2||'%' OR r.imei=$2 OR r.identity->>'serial'=$2) ORDER BY r.created_at DESC LIMIT 100`,[branchId,q])).rows};
  const rows=(await query(`SELECT i.*,p.name,p.sku,u.display_name AS inspector,(SELECT COALESCE(jsonb_agg(ph.id),'[]') FROM device_inspection_photos ph WHERE ph.inspection_id=i.id) AS photos FROM device_inspections i JOIN products p ON p.id=i.product_id JOIN users u ON u.id=i.created_by WHERE i.branch_id=$1 AND (p.name ILIKE '%'||$2||'%' OR p.sku ILIKE '%'||$2||'%' OR i.identity->>'serial'=$2 OR i.identity->>'imei1'=$2 OR i.identity->>'imei2'=$2) ORDER BY i.created_at DESC LIMIT 50`,[branchId,q])).rows;
  return {...common,rows,products};
 }
 if(tab==='rates')return {...common,rows:(await query('SELECT r.*,g.name AS government,a.name AS area FROM shipping_rates r LEFT JOIN carrier_locations g ON g.kind=\'government\' AND g.parent_id=0 AND g.external_id=r.government_id LEFT JOIN carrier_locations a ON a.kind=\'area\' AND a.parent_id=r.government_id AND a.external_id=r.area_id WHERE r.branch_id=$1 ORDER BY g.name,a.name',[branchId])).rows,governments:(await query("SELECT external_id AS id,name FROM carrier_locations WHERE kind='government' ORDER BY name")).rows,areas:(await query("SELECT external_id AS id,parent_id,name FROM carrier_locations WHERE kind='area' ORDER BY name")).rows,pending:(await query("SELECT id,order_number,shipping_total,shipping_review,version FROM online_orders WHERE branch_id=$1 AND status='DRAFT' AND shipping_review->>'exception'='true' AND NOT(shipping_review ? 'approvedBy') ORDER BY created_at LIMIT 100",[branchId])).rows};
 if(tab==='alerts'){
  const settings=(await query('SELECT * FROM online_alert_settings WHERE branch_id=$1',[branchId])).rows[0]||{draft_hours:24,prepare_hours:48,shipping_hours:72,return_hours:48};
  const rows=(await query(`SELECT o.id,o.order_number,o.status,o.customer_name,o.customer_phone,o.version,o.status_changed_at,s.status_text,s.synced_at,s.last_error,f.assignee_id,f.next_at,f.notes,f.version AS followup_version,u.display_name AS assignee,
   CASE WHEN o.status='DRAFT' THEN 'تأكيد الطلب' WHEN o.status IN ('CONFIRMED','PREPARED','ASSIGNED') THEN 'تجهيز وإرسال' WHEN o.status='RETURN_PENDING' THEN 'استلام المرتجع' ELSE 'متابعة الشحن' END AS reason
   FROM online_orders o LEFT JOIN carrier_shipments s ON s.order_id=o.id LEFT JOIN online_followups f ON f.order_id=o.id LEFT JOIN users u ON u.id=f.assignee_id
   WHERE o.branch_id=$1 AND o.status NOT IN ('CANCELLED','RETURNED','DELIVERED') AND ((CASE WHEN o.status='OUT_FOR_DELIVERY' THEN COALESCE(s.status_changed_at,o.status_changed_at) ELSE o.status_changed_at END)<now()-make_interval(hours=>(CASE WHEN o.status='DRAFT' THEN $2 WHEN o.status IN ('CONFIRMED','PREPARED','ASSIGNED') THEN $3 WHEN o.status='RETURN_PENDING' THEN $5 ELSE $4 END)::integer) OR s.last_error IS NOT NULL)
   ORDER BY COALESCE(f.next_at,o.status_changed_at),o.id LIMIT 100`,[branchId,settings.draft_hours,settings.prepare_hours,settings.shipping_hours,settings.return_hours])).rows;
  return {...common,settings,rows,users:actor.permissions.some(p=>['system.admin','online.prepare'].includes(p))?(await query('SELECT id,display_name AS name FROM users WHERE active AND branch_id=$1 ORDER BY display_name',[branchId])).rows:[]};
 }
 if(tab==='commissions'){
  const rows=(await query(`SELECT c.*,o.order_number,o.customer_name,o.status AS order_status,o.total,u.display_name AS seller,
    CASE WHEN o.delivery_mode='PICKUP' OR EXISTS(SELECT 1 FROM wallet_transfers wt WHERE wt.online_order_id=o.id AND wt.status='CONFIRMED') THEN o.total
      ELSE COALESCE((SELECT sum(a.amount) FROM commission_collections a WHERE a.order_id=o.id),0) END AS collected
    FROM sales_commissions c JOIN online_orders o ON o.id=c.order_id JOIN users u ON u.id=c.user_id WHERE c.branch_id=$1 ORDER BY c.created_at DESC LIMIT 100`,[branchId])).rows.map(r=>({...r,state:commissionState(r.order_status,Number(r.collected),Number(r.total),Boolean(r.paid_at),Boolean(r.recovered_at))}));
  return {...common,rows,users:(await query('SELECT id,display_name AS name FROM users WHERE active AND branch_id=$1 ORDER BY display_name',[branchId])).rows,rules:(await query('SELECT * FROM sales_commission_rules WHERE branch_id=$1',[branchId])).rows,collections:(await query("SELECT t.id,t.courier_id,c.name,t.kind,t.amount-COALESCE((SELECT sum(a.amount) FROM commission_collections a WHERE a.transaction_id=t.id),0) AS available,t.created_at FROM online_courier_transactions t JOIN online_couriers c ON c.id=t.courier_id WHERE t.branch_id=$1 AND t.kind IN ('COLLECTION','EXPENSE','DEDUCTION') ORDER BY t.created_at DESC LIMIT 100",[branchId])).rows};
 }
 const rows=(await query(`SELECT w.*,p.name,p.sku,s.sale_number,c.name AS customer,c.phone,NOT EXISTS(SELECT 1 FROM return_items ri JOIN returns r ON r.id=ri.return_id WHERE ri.sale_item_id=w.sale_item_id AND r.status='COMPLETED') AS not_returned FROM device_warranties w JOIN products p ON p.id=w.product_id JOIN sale_items i ON i.id=w.sale_item_id JOIN sales s ON s.id=i.sale_id LEFT JOIN customers c ON c.id=s.customer_id WHERE w.branch_id=$1 AND (p.name ILIKE '%'||$2||'%' OR s.sale_number ILIKE '%'||$2||'%' OR w.identity->>'serial'=$2 OR w.identity->>'imei1'=$2 OR w.identity->>'imei2'=$2) ORDER BY w.created_at DESC LIMIT 100`,[branchId,q])).rows;
 const candidates=(await query(`
  SELECT i.id,p.name,s.sale_number
  FROM sale_items i
  JOIN sales s ON s.id=i.sale_id
  JOIN products p ON p.id=i.product_id
  WHERE s.branch_id=$1
    AND s.status='COMPLETED'
    AND i.quantity=1
    AND (
      (
        COALESCE((p.device_details->>'warrantyMonths')::integer,0)>0
        AND (COALESCE(p.device_details->>'serial','')<>'' OR COALESCE(p.device_details->>'imei1','')<>'' OR COALESCE(p.device_details->>'imei2','')<>'')
      )
      OR (
        i.bundle_snapshot
        AND EXISTS (
          SELECT 1
          FROM jsonb_array_elements(CASE WHEN jsonb_typeof(i.recipe_snapshot)='array' THEN i.recipe_snapshot ELSE '[]'::jsonb END) AS component(value)
          JOIN products bp ON bp.id=(component.value->>'productId')::uuid
          WHERE COALESCE((bp.device_details->>'warrantyMonths')::integer,0)>0
            AND (COALESCE(bp.device_details->>'serial','')<>'' OR COALESCE(bp.device_details->>'imei1','')<>'' OR COALESCE(bp.device_details->>'imei2','')<>'')
        )
      )
    )
    AND NOT EXISTS(SELECT 1 FROM device_warranties w WHERE w.sale_item_id=i.id)
    AND (p.name ILIKE '%'||$2||'%' OR s.sale_number ILIKE '%'||$2||'%')
  ORDER BY s.created_at DESC
  LIMIT 100`,[branchId,q])).rows;
 const cases=(await query(`SELECT c.*,w.product_id,w.ends_at,p.name,(SELECT jsonb_agg(jsonb_build_object('status',e.status,'notes',e.notes,'at',e.created_at,'actor',u.display_name) ORDER BY e.created_at) FROM device_service_events e JOIN users u ON u.id=e.created_by WHERE e.case_id=c.id) AS events FROM device_service_cases c JOIN device_warranties w ON w.id=c.warranty_id JOIN products p ON p.id=w.product_id WHERE w.branch_id=$1 ORDER BY c.created_at DESC LIMIT 100`,[branchId])).rows;
 return {...common,rows,candidates,cases};
}

export async function operationMutation(actor:Actor,body:Record<string,any>){
 const permissions:Record<string,string>={'device-review':'devices.inspect','inspection':'devices.inspect','rate':'online.shipping','approve-shipping':'online.shipping','alert-settings':'online.prepare','followup':'online.prepare','commission-rule':'online.commissions','allocate-collection':'online.commissions','pay-commission':'online.commissions','recover-commission':'online.commissions','warranty-issue':'devices.service','service-open':'devices.service','service-update':'devices.service'};
 if(!Object.hasOwn(permissions,body.action))throw new Error('VALIDATION:إجراء غير صحيح.');operationAccess(actor,permissions[body.action]);
 const branchId=branchOf(actor,body.branchId),key=requiredUuid(body.requestKey,'مفتاح العملية');
 const photos:Buffer[]=[];
 if(body.action==='inspection'){
  if(!Array.isArray(body.photos)||body.photos.length>4)throw new Error('VALIDATION:الحد الأقصى أربع صور.');
  for(const photo of body.photos){if(typeof photo!=='string'||photo.length>2800000||!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(photo))throw new Error('VALIDATION:استخدم صور JPG أو PNG أو WebP أقل من 2MB.');
   try{const image=await sharp(Buffer.from(photo.split(',')[1],'base64'),{limitInputPixels:16000000}).rotate().resize({width:1600,height:1600,fit:'inside',withoutEnlargement:true}).jpeg({quality:80}).toBuffer();if(image.length>2097152)throw new Error();photos.push(image);}catch{throw new Error('VALIDATION:صورة غير صالحة أو أبعادها كبيرة جدًا.');}
  }
 }
 return transaction(client=>idempotentOperation(client,actor.id,key,'device-operations',body,async()=>{
  if(!(await client.query('SELECT 1 FROM branches WHERE id=$1 AND active FOR SHARE',[branchId])).rowCount)throw new Error('VALIDATION:فرع غير نشط.');
  let result:Record<string,any>={ok:true};let entity=branchId;
  if(body.action==='device-review'){
   const product=(await client.query("SELECT id,device_details FROM products WHERE id=$1 AND archived_at IS NULL AND device_details->>'type' IN ('PHONE','DEVICE') FOR SHARE",[requiredUuid(body.productId,'الجهاز')])).rows[0];
   if(!product)throw new Error('VALIDATION:اختر جهازًا مسجلًا.');
   if(actor.branchId&&!(await client.query('SELECT 1 FROM products p WHERE p.id=$1 AND (p.created_by=$3 OR EXISTS(SELECT 1 FROM inventory_balances b JOIN warehouses w ON w.id=b.warehouse_id WHERE b.product_id=p.id AND w.branch_id=$2 AND b.quantity>0))',[product.id,branchId,actor.id])).rowCount)throw new AuthorizationError('الجهاز غير متاح للمراجعة في هذا الفرع.');
   const review=reviewInput(body,product.device_details);
   entity=(await client.query('INSERT INTO device_external_reviews(product_id,branch_id,imei,identity,source,result,fee_amount,checked_at,reference,notes,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id',[product.id,branchId,review.imei,JSON.stringify(product.device_details),review.source,review.result,review.feeAmount,review.checkedAt,note(body.reference,500),note(body.notes),actor.id])).rows[0].id;
   result={id:entity,recordingMethod:'MANUAL',automaticCheckPerformed:false};
  }
  if(body.action==='inspection'){
   const product=(await client.query("SELECT id,device_details FROM products WHERE id=$1 AND archived_at IS NULL AND device_details->>'type' IN ('PHONE','DEVICE') FOR SHARE",[requiredUuid(body.productId,'الجهاز')])).rows[0];if(!product)throw new Error('VALIDATION:اختر جهازًا.');
   if(actor.branchId&&!(await client.query('SELECT 1 FROM products p WHERE p.id=$1 AND (p.created_by=$3 OR EXISTS(SELECT 1 FROM inventory_balances b JOIN warehouses w ON w.id=b.warehouse_id WHERE b.product_id=p.id AND w.branch_id=$2 AND b.quantity>0))',[product.id,branchId,actor.id])).rowCount)throw new AuthorizationError('الجهاز غير متاح للفحص في هذا الفرع.');
   if(!body.checks||typeof body.checks!=='object'||Array.isArray(body.checks))throw new Error('VALIDATION:أكمل الفحص.');
   const checks:Record<string,string>={};for(const name of ['screen','battery','cameras','network','charging','audio','buttons','biometrics','accountLock']){if(!['PASS','FAIL','NA'].includes(body.checks[name]))throw new Error('VALIDATION:أكمل جميع بنود الفحص.');checks[name]=body.checks[name];}
   checks.replacedParts=note(body.checks.replacedParts||'لا يوجد',1000);
   entity=(await client.query('INSERT INTO device_inspections(product_id,branch_id,checks,notes,identity,created_by) VALUES($1,$2,$3,$4,$5,$6) RETURNING id',[product.id,branchId,JSON.stringify(checks),note(body.notes),JSON.stringify(product.device_details),actor.id])).rows[0].id;
   for(const image of photos)await client.query("INSERT INTO device_inspection_photos(inspection_id,image,mime) VALUES($1,$2,'image/jpeg')",[entity,image]);result={id:entity};
  }
  if(body.action==='rate'){
   const government=Number(body.governmentId),area=Number(body.areaId||0);if(!Number.isInteger(government)||government<1||!Number.isInteger(area)||area<0)throw new Error('VALIDATION:منطقة غير صحيحة.');
   if(!(await client.query("SELECT 1 FROM carrier_locations WHERE kind='government' AND external_id=$1",[government])).rowCount||(area&&!(await client.query("SELECT 1 FROM carrier_locations WHERE kind='area' AND parent_id=$1 AND external_id=$2",[government,area])).rowCount))throw new Error('VALIDATION:حمّل المحافظة والمنطقة من قائمة شركة الشحن أولًا.');
   const active=body.active;if(typeof active!=='boolean')throw new Error('VALIDATION:حالة التعريفة غير صحيحة.');
   await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[`shipping-rate:${branchId}:${government}:${area}`]);
   const old=(await client.query('SELECT id,version FROM shipping_rates WHERE branch_id=$1 AND government_id=$2 AND area_id=$3 FOR UPDATE',[branchId,government,area])).rows[0];
   if(old&&Number(body.version)!==old.version)throw new Error('VALIDATION:تغيرت التعريفة. حدّث الصفحة.');
   entity=(await client.query('INSERT INTO shipping_rates(branch_id,government_id,area_id,amount,active,updated_by) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(branch_id,government_id,area_id) DO UPDATE SET amount=EXCLUDED.amount,active=EXCLUDED.active,updated_by=EXCLUDED.updated_by,version=shipping_rates.version+1,updated_at=now() RETURNING id',[branchId,government,area,number(body.amount),active,actor.id])).rows[0].id;
  }
  if(body.action==='approve-shipping'){
   const order=(await client.query('SELECT * FROM online_orders WHERE id=$1 AND branch_id=$2 FOR UPDATE',[requiredUuid(body.orderId,'الطلب'),branchId])).rows[0];
   if(!order||order.status!=='DRAFT'||order.version!==Number(body.version)||!order.shipping_review.exception||order.shipping_review.approvedBy)throw new Error('VALIDATION:حدّث الطلب؛ الاستثناء غير متاح للاعتماد.');
   await client.query('UPDATE online_orders SET shipping_review=$2,version=version+1,updated_at=now() WHERE id=$1',[order.id,JSON.stringify({...order.shipping_review,approvedBy:actor.id,approvedAt:new Date().toISOString(),approvalNote:note(body.notes)})]);entity=order.id;
  }
  if(body.action==='alert-settings'){
   const values=['draft_hours','prepare_hours','shipping_hours','return_hours'].map(k=>{const n=number(body[k],720);if(!Number.isInteger(n)||n<1)throw new Error('VALIDATION:المدة من ساعة إلى 720 ساعة.');return n;});
   await client.query('INSERT INTO online_alert_settings(branch_id,draft_hours,prepare_hours,shipping_hours,return_hours,updated_by) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(branch_id) DO UPDATE SET draft_hours=$2,prepare_hours=$3,shipping_hours=$4,return_hours=$5,updated_by=$6',[branchId,...values,actor.id]);
  }
  if(body.action==='followup'){
   entity=requiredUuid(body.orderId,'الطلب');if(!(await client.query('SELECT 1 FROM online_orders WHERE id=$1 AND branch_id=$2 FOR UPDATE',[entity,branchId])).rowCount)throw new Error('VALIDATION:طلب غير متاح.');
   const assignee=requiredUuid(body.assigneeId,'المسؤول');if(!(await client.query('SELECT 1 FROM users WHERE id=$1 AND active AND branch_id=$2',[assignee,branchId])).rowCount)throw new Error('VALIDATION:اختر موظفًا نشطًا من نفس الفرع.');
   if(typeof body.nextAt!=='string'||!body.nextAt.trim()||body.nextAt.length>40)throw new Error('VALIDATION:موعد متابعة غير صحيح.');
   const date=new Date(body.nextAt);if(!Number.isFinite(date.getTime()))throw new Error('VALIDATION:موعد متابعة غير صحيح.');
   const old=(await client.query('SELECT version FROM online_followups WHERE order_id=$1',[entity])).rows[0];if(old&&Number(body.version)!==old.version)throw new Error('VALIDATION:تغيرت المتابعة؛ حدّث الصفحة.');
   await client.query('INSERT INTO online_followups(order_id,assignee_id,next_at,notes,updated_by) VALUES($1,$2,$3,$4,$5) ON CONFLICT(order_id) DO UPDATE SET assignee_id=$2,next_at=$3,notes=$4,updated_by=$5,updated_at=now(),version=online_followups.version+1',[entity,assignee,date,note(body.notes),actor.id]);
  }
  if(body.action==='commission-rule'){
   const user=requiredUuid(body.userId,'الموظف');if(!(await client.query('SELECT 1 FROM users WHERE id=$1 AND active AND branch_id=$2',[user,branchId])).rowCount)throw new Error('VALIDATION:اختر موظفًا من الفرع.');
   if(!['FIXED','PERCENT'].includes(body.mode)||typeof body.active!=='boolean')throw new Error('VALIDATION:إعداد عمولة غير صحيح.');
   await client.query('INSERT INTO sales_commission_rules(user_id,branch_id,mode,value,active,updated_by) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(user_id,branch_id) DO UPDATE SET mode=$3,value=$4,active=$5,updated_by=$6,updated_at=now()',[user,branchId,body.mode,number(body.value,body.mode==='PERCENT'?100:1e7),body.active,actor.id]);entity=user;
  }
  if(['allocate-collection','pay-commission','recover-commission'].includes(body.action)){
   const order=(await client.query('SELECT * FROM online_orders WHERE id=$1 AND branch_id=$2 FOR UPDATE',[requiredUuid(body.orderId,'الطلب'),branchId])).rows[0];if(!order)throw new Error('VALIDATION:طلب غير متاح.');entity=order.id;
   const commission=(await client.query('SELECT * FROM sales_commissions WHERE order_id=$1 FOR UPDATE',[order.id])).rows[0];if(!commission)throw new Error('VALIDATION:لا توجد عمولة مسجلة لهذا الطلب.');
   if(body.action==='allocate-collection'){
    if(order.status!=='DELIVERED')throw new Error('VALIDATION:الطلب لم يتم تسليمه.');
    const txn=(await client.query("SELECT * FROM online_courier_transactions WHERE id=$1 AND branch_id=$2 AND kind IN ('COLLECTION','EXPENSE','DEDUCTION') FOR UPDATE",[requiredUuid(body.transactionId,'التحصيل'),branchId])).rows[0];
    if(!txn||txn.courier_id!==order.courier_id)throw new Error('VALIDATION:اختر تسوية مسجلة لنفس المندوب.');
    const used=Number((await client.query('SELECT COALESCE(sum(amount),0) AS n FROM commission_collections WHERE transaction_id=$1',[txn.id])).rows[0].n),collected=Number((await client.query('SELECT COALESCE(sum(amount),0) AS n FROM commission_collections WHERE order_id=$1',[order.id])).rows[0].n);
    const value=number(body.amount);if(value<=0||value>amount(Number(txn.amount)-used)||value>amount(Number(order.total)-collected))throw new Error('VALIDATION:المبلغ يتجاوز المتبقي في الطلب أو التحصيل.');
    await client.query('INSERT INTO commission_collections(transaction_id,order_id,amount,created_by) VALUES($1,$2,$3,$4) ON CONFLICT(transaction_id,order_id) DO UPDATE SET amount=commission_collections.amount+EXCLUDED.amount',[txn.id,order.id,value,actor.id]);
   }else{
    const prepaidWallet = Boolean((await client.query("SELECT 1 FROM wallet_transfers WHERE online_order_id=$1 AND status='CONFIRMED' LIMIT 1", [order.id])).rowCount);
    const collected = order.delivery_mode === 'PICKUP' || prepaidWallet
      ? Number(order.total)
      : Number((await client.query('SELECT COALESCE(sum(amount),0) AS n FROM commission_collections WHERE order_id=$1',[order.id])).rows[0].n);
    const state=commissionState(order.status,collected,Number(order.total),Boolean(commission.paid_at),Boolean(commission.recovered_at)),recover=body.action==='recover-commission';
    if(state!==(recover?'RECOVERY_DUE':'DUE')||Number(commission.expected)<=0)throw new Error('VALIDATION:العمولة غير متاحة لهذه العملية.');
    const value=Number(commission.expected),reference=randomUUID();
    await moveDrawer(client,branchId,actor.id,recover?value:-value,recover?'commission-recovery':'commission-payment',reference);
    await postJournal(client,{branchId,actorId:actor.id,source:recover?'commission-recovery':'commission-payment',sourceId:reference,memo:note(body.notes),lines:recover?[{code:'SYS-CASH',debit:value},{code:'SYS-SALES-COMMISSION',credit:value}]:[{code:'SYS-SALES-COMMISSION',debit:value},{code:'SYS-CASH',credit:value}]});
    await client.query(recover?'UPDATE sales_commissions SET recovered_at=now(),recovered_by=$2 WHERE order_id=$1':'UPDATE sales_commissions SET paid_at=now(),paid_by=$2 WHERE order_id=$1',[order.id,actor.id]);
   }
  }
  if(body.action==='warranty-issue'){
   const id=requiredUuid(body.saleItemId,'بند الفاتورة');if(!(await client.query('SELECT 1 FROM sale_items i JOIN sales s ON s.id=i.sale_id WHERE i.id=$1 AND s.branch_id=$2',[id,branchId])).rowCount)throw new Error('VALIDATION:فاتورة غير متاحة.');
   result=await issueWarranty(client,id,actor.id)||{};if(!result.id)throw new Error('VALIDATION:الجهاز يحتاج سيريال وضمانًا محددًا وفاتورة مكتملة بدون مرتجع.');entity=result.id;
  }
  if(body.action==='service-open'){
   const w=(await client.query('SELECT * FROM device_warranties WHERE id=$1 AND branch_id=$2 FOR UPDATE',[requiredUuid(body.warrantyId,'الضمان'),branchId])).rows[0];if(!w||!matchDevice(w.identity,body.scanned))throw new Error('VALIDATION:امسح هوية الجهاز المطابقة لشهادة الضمان.');
   const returned=(await client.query("SELECT 1 FROM return_items i JOIN returns r ON r.id=i.return_id WHERE i.sale_item_id=$1 AND r.status='COMPLETED'",[w.sale_item_id])).rowCount;
   await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['service-device:'+w.product_id]);
   if((await client.query("SELECT 1 FROM device_service_cases c JOIN device_warranties d ON d.id=c.warranty_id WHERE d.product_id=$1 AND c.status<>'HANDED_OVER'",[w.product_id])).rowCount)throw new Error('VALIDATION:يوجد ملف صيانة مفتوح لنفس الجهاز.');
   const covered=w.status==='ACTIVE'&&!returned&&new Date(w.ends_at).getTime()>=Date.now();
   entity=(await client.query('INSERT INTO device_service_cases(warranty_id,complaint,warranty_covered,created_by) VALUES($1,$2,$3,$4) RETURNING id',[w.id,note(body.complaint),covered,actor.id])).rows[0].id;
   await client.query("INSERT INTO device_service_events(case_id,status,notes,created_by) VALUES($1,'RECEIVED',$2,$3)",[entity,note(body.complaint),actor.id]);result={id:entity};
  }
  if(body.action==='service-update'){
   const c=(await client.query('SELECT c.*,w.identity FROM device_service_cases c JOIN device_warranties w ON w.id=c.warranty_id WHERE c.id=$1 AND w.branch_id=$2 FOR UPDATE OF c',[requiredUuid(body.caseId,'الصيانة'),branchId])).rows[0];
   const next:Record<string,string>={RECEIVED:'DIAGNOSED',DIAGNOSED:'REPAIRING',REPAIRING:'READY',READY:'HANDED_OVER'};
   if(!c||c.version!==Number(body.version)||next[c.status]!==body.status)throw new Error('VALIDATION:حدّث الصفحة واتبع مراحل الصيانة بالترتيب.');
   if(body.status==='HANDED_OVER'&&!matchDevice(c.identity,body.scanned))throw new Error('VALIDATION:امسح الجهاز قبل تسليمه للعميل.');
   entity=c.id;const notes=note(body.notes);await client.query('UPDATE device_service_cases SET status=$2,notes=$3,estimate=$4,version=version+1,updated_at=now() WHERE id=$1',[c.id,body.status,notes,number(body.estimate??c.estimate)]);
   await client.query('INSERT INTO device_service_events(case_id,status,notes,created_by) VALUES($1,$2,$3,$4)',[c.id,body.status,notes,actor.id]);
  }
  await client.query("INSERT INTO audit_logs(user_id,action,entity_type,entity_id,after_data) VALUES($1,$2,'device_operations',$3,$4)",[actor.id,'OPS_'+body.action.toUpperCase(),entity,JSON.stringify({branchId,notes:typeof body.notes==='string'?body.notes.slice(0,2000):undefined})]);
  return result;
 }));
}
