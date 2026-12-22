import { transaction } from '@/lib/server/db';
import type { PoolClient } from 'pg';
import { assertActorBranch, type Actor } from '@/lib/server/auth';
import { positiveNumber, requiredUuid } from '@/lib/server/http';
import { calculateReturnAmount, returnAllocation } from '@/lib/domain/returns';
import { amount, moveDrawer, paymentAccount, postJournal } from '@/lib/domain/ledger';
import { postInventoryMovement } from '@/lib/domain/inventory';
import { convertQuantity, assertQuantityPrecision, assertQuantityForUnit } from '@/lib/domain/units';
import { reversePoints,loyaltyAccount } from '@/lib/domain/crm';
import { matchDevice } from '@/lib/domain/operations-rules';
import { deviceIdentifiers } from '@/lib/domain/device-details';
import { idempotentOperation } from '@/lib/domain/requests';
import { ValidationError } from '@/lib/server/errors';

type PendingReturn = { id: string; return_number: string };

export async function postSaleReturn(body:Record<string,any>,actor:Actor,existingClient?:PoolClient,pendingReturn?:PendingReturn){
 if(pendingReturn&&!existingClient)throw new Error('Draft approval requires an existing transaction.');
 const saleId=requiredUuid(body?.saleId,'Sale');
 if(!Array.isArray(body.items)||!body.items.length||body.items.length>100)throw new Error('VALIDATION:Select 1–100 return lines.');
 const lines=body.items.map((line:Record<string,unknown>)=>{const quantity=positiveNumber(line?.quantity,'Return quantity');assertQuantityPrecision(quantity,6,'Return quantity');return{id:requiredUuid(line?.saleItemId,'Sale item'),quantity,condition:line?.condition||'RESELLABLE',batchId:line?.batchId?requiredUuid(line.batchId,'Batch'):null};});
 if(new Set(lines.map(line=>line.id)).size!==lines.length||lines.some(line=>!['RESELLABLE','DAMAGED'].includes(String(line.condition))))throw new Error('VALIDATION:Duplicate return line or invalid condition.');
 const requestedMethod=body.refundMethod||'CASH';if(!['CASH','CARD','BANK','WALLET','GIFT'].includes(requestedMethod))throw new Error('VALIDATION:Invalid refund method.');
 const work=async (client:PoolClient)=>{
  const sale=(await client.query("SELECT * FROM sales WHERE id=$1 AND status IN ('COMPLETED','RETURNED') FOR UPDATE",[saleId])).rows[0];if(!sale)throw new Error('VALIDATION:Completed sale was not found.');assertActorBranch(actor,sale.branch_id);
  if(!existingClient&&(await client.query('SELECT 1 FROM online_orders WHERE sale_id=$1',[saleId])).rowCount)throw new Error('VALIDATION:سجل هذا المرتجع من قسم الأونلاين حتى تتطابق حالة الطلب والمخزون.');
  const walletTransfers=(await client.query<{id:string;status:string;amount:string}>("SELECT id,status,amount FROM wallet_transfers WHERE sale_id=$1 FOR UPDATE",[saleId])).rows;
  if(walletTransfers.some(transfer=>transfer.status==='PENDING'))throw new Error('VALIDATION:لا يمكن إرجاع فاتورة بها تحويل محفظة بانتظار التأكيد. يجب تأكيد أو رفض التحويل من المالية أولًا.');
  const gift=(await client.query("SELECT gift_card_id FROM sale_payments WHERE sale_id=$1 AND method='GIFT'",[saleId])).rows[0];
  const method=gift?'GIFT':requestedMethod;if(method==='GIFT'&&!gift)throw new Error('VALIDATION:This sale was not paid with a gift card.');
  const calculated=[];let total=0,tax=0;
  for(const line of lines){
   const item=(await client.query('SELECT si.*,p.inventory_unit_id,p.track_batches,p.device_details,u.dimension,u.decimal_precision FROM sale_items si JOIN products p ON p.id=si.product_id JOIN units u ON u.id=si.unit_id WHERE si.id=$1 AND si.sale_id=$2 FOR UPDATE OF si',[line.id,saleId])).rows[0];if(!item)throw new Error('VALIDATION:Item does not belong to this sale.');
   assertQuantityForUnit(line.quantity,{dimension:item.dimension,decimalPrecision:Number(item.decimal_precision)},'Return quantity');
   let deviceIdentity=item.device_details;
   if(item.bundle_snapshot&&Array.isArray(item.recipe_snapshot)){
    if(!Number.isInteger(line.quantity))throw new ValidationError('Bundle return quantity must be a whole number.');
    const ids=item.recipe_snapshot.map((component:Record<string,unknown>)=>component.productId).filter((id:unknown)=>typeof id==='string');
    const componentDevices=(await client.query('SELECT device_details FROM products WHERE id=ANY($1::uuid[])',[ids])).rows.filter(component=>deviceIdentifiers(component.device_details).length);
    if(componentDevices.length>1)throw new Error('VALIDATION:This bundle contains more than one identified device; contact an administrator to process its return.');
    if(componentDevices.length)deviceIdentity=componentDevices[0].device_details;
   }
   if(deviceIdentifiers(deviceIdentity).length&&!Number.isInteger(line.quantity))throw new ValidationError('Serialized device return quantity must be a whole number.');
   if(!existingClient&&deviceIdentifiers(deviceIdentity).length&&!matchDevice(deviceIdentity,body.deviceScans?.[line.id]))throw new Error('VALIDATION:امسح سيريال أو IMEI الجهاز الصحيح قبل اعتماد المرتجع.');
   const prior=(await client.query("SELECT COALESCE(SUM(i.quantity),0) AS quantity, COALESCE(SUM(i.amount),0) AS refunded FROM return_items i JOIN returns r ON r.id=i.return_id WHERE i.sale_item_id=$1 AND r.status='COMPLETED'",[item.id])).rows[0];
   const sold=Number(item.quantity), returned=Number(prior.quantity);
   const value=calculateReturnAmount(sold,returned,line.quantity,Number(item.line_total),Number(prior.refunded));
   total=amount(total+value);
   tax=amount(tax+returnAllocation(sold,returned,line.quantity,Number(item.tax_total)));
   if(line.condition==='RESELLABLE'&&!item.bundle_snapshot&&Array.isArray(item.recipe_snapshot)&&item.recipe_snapshot.length)throw new Error('VALIDATION:Prepared recipe returns cannot be restocked. Choose the non-resellable condition.');
   if(item.bundle_snapshot&&line.batchId)throw new Error('VALIDATION:Choose a bundle return without selecting a single batch.');
   calculated.push({line,item,value});
  }
  const invoices=(await client.query<{id:string;total:string;paid_total:string;credit_total:string}>("SELECT id,total,paid_total,credit_total FROM customer_invoices WHERE sale_id=$1 AND status IN ('UNPAID','PARTIAL') ORDER BY created_at,id FOR UPDATE",[saleId])).rows;
  const invoiceCredits:Array<{id:string;credit:number}>=[];
  let remainingToCredit=total;
  let arCredited=0;
  for(const invoice of invoices){
   if(remainingToCredit<=0.00001)break;
   const openBalance=Math.max(0,Number(invoice.total)-Number(invoice.paid_total)-Number(invoice.credit_total));
   const applied=amount(Math.min(remainingToCredit,openBalance));
   if(applied>0){invoiceCredits.push({id:invoice.id,credit:applied});arCredited=amount(arCredited+applied);remainingToCredit=amount(remainingToCredit-applied);}
  }
  let disputedCredited=0;
  let disputedAccountCode='SYS-WALLET-DISPUTED';
  if(!sale.customer_id&&remainingToCredit>0.00001){
   const rejectedWalletTotal=amount(walletTransfers.filter(t=>t.status==='REJECTED'||t.status==='EXPIRED').reduce((sum,t)=>sum+Number(t.amount),0));
   if(rejectedWalletTotal>0){
    const priorCredited=Number((await client.query("SELECT COALESCE(SUM(credit_total),0) AS total FROM returns WHERE sale_id=$1 AND status='COMPLETED'",[saleId])).rows[0].total);
    const remainingDisputed=Math.max(0,amount(rejectedWalletTotal-priorCredited));
    disputedCredited=amount(Math.min(remainingToCredit,remainingDisputed));
    if(disputedCredited>0){
     const hasDisputed=await client.query("SELECT 1 FROM accounts WHERE code='SYS-WALLET-DISPUTED' AND active");
     if(!hasDisputed.rowCount)disputedAccountCode='SYS-CASH-VAR';
    }
   }
  }
  const credited=amount(arCredited+disputedCredited);
  const refund=amount(total-credited);
  const isDraft=!pendingReturn&&Boolean(body?.asDraft||body?.status==='DRAFT');
  if(isDraft&&lines.some(line=>line.batchId))throw new Error('VALIDATION:Draft returns cannot retain a selected batch. Omit the batch to restore the original sale allocations on approval, or complete the return immediately.');
  const record=pendingReturn
   ?(await client.query("UPDATE returns SET total=$2,refund_method=$3,credit_total=$4,refund_total=$5,status='COMPLETED' WHERE id=$1 RETURNING id,return_number",[pendingReturn.id,total,method,credited,refund])).rows[0]
   :(await client.query("INSERT INTO returns(return_number,sale_id,branch_id,warehouse_id,total,refund_method,credit_total,refund_total,notes,created_by,status) VALUES('RET-'||gen_random_uuid(),$1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id,return_number",[saleId,sale.branch_id,sale.warehouse_id,total,method,credited,refund,typeof body.notes==='string'?body.notes.slice(0,1000):null,actor.id,isDraft?'DRAFT':'COMPLETED'])).rows[0];
  if(isDraft){
   for(const {line,item,value} of calculated){
    await client.query('INSERT INTO return_items(return_id,sale_item_id,product_id,variant_id,unit_id,quantity,amount,condition) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[record.id,item.id,item.product_id,item.variant_id,item.unit_id,line.quantity,value,line.condition]);
   }
   await client.query("INSERT INTO audit_logs(user_id,action,entity_type,entity_id,after_data) VALUES($1,'SALE_RETURN_DRAFT_CREATED','sale_return',$2,$3)",[actor.id,record.id,JSON.stringify({saleId,total,credited,refund,method})]);
   return{id:record.id,returnNumber:record.return_number,total,creditTotal:credited,refundTotal:refund,refundMethod:method,status:'DRAFT'};
  }
  // Replace only unposted draft lines, in the same transaction as validation,
  // settlement and stock posting. Any failure restores the original draft.
  if(pendingReturn)await client.query('DELETE FROM return_items WHERE return_id=$1',[record.id]);
  if(method==='CASH'&&refund>0)await moveDrawer(client,sale.branch_id,actor.id,-refund,'sale_return',record.id);
  if(method==='GIFT'&&refund>0){await client.query('UPDATE gift_cards SET balance=balance+$2 WHERE id=$1',[gift.gift_card_id,refund]);await client.query("INSERT INTO gift_card_movements(gift_card_id,amount,kind,reference_id) VALUES($1,$2,'RETURN',$3)",[gift.gift_card_id,refund,record.id]);}
  for(const itemCredit of invoiceCredits){
   await client.query("UPDATE customer_invoices SET credit_total=credit_total+$2,status=CASE WHEN total-paid_total-credit_total-$2=0 THEN 'PAID' ELSE 'PARTIAL' END,updated_at=now() WHERE id=$1",[itemCredit.id,itemCredit.credit]);
  }
  for(const {line,item,value} of calculated){
   await client.query('INSERT INTO return_items(return_id,sale_item_id,product_id,variant_id,unit_id,quantity,amount,condition) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[record.id,item.id,item.product_id,item.variant_id,item.unit_id,line.quantity,value,line.condition]);
   if(line.condition!=='RESELLABLE')continue;
   if(item.bundle_snapshot){
    if(!Array.isArray(item.recipe_snapshot)||!item.recipe_snapshot.length)throw new Error('VALIDATION:Bundle contents are missing from the sale snapshot.');
    for(const component of item.recipe_snapshot as Array<{productId:string;unitId:string;quantity:number}>){
     if(!component||typeof component.productId!=='string'||typeof component.unitId!=='string'||!Number.isFinite(Number(component.quantity))||Number(component.quantity)<=0)throw new Error('VALIDATION:Invalid bundle contents snapshot.');
     const stock=(await client.query('SELECT track_batches FROM products WHERE id=$1 FOR KEY SHARE',[component.productId])).rows[0];
     if(!stock)throw new Error('VALIDATION:A bundle component is unavailable; return it as non-resellable.');
     if(stock.track_batches)throw new Error('VALIDATION:Bundle components cannot use batch tracking during return; return as non-resellable and reconcile the batch.');
     await postInventoryMovement(client,{warehouseId:sale.warehouse_id,productId:component.productId,unitId:component.unitId,quantity:Number(component.quantity)*line.quantity,direction:'IN',movementType:'SALE_RETURN',referenceType:'sale_return',referenceId:record.id,actorId:actor.id});
    }
    continue;
   }
   const baseQty=await convertQuantity(client,line.quantity,item.unit_id,item.inventory_unit_id,item.product_id);const factor=baseQty/line.quantity;
   if(item.track_batches){
    const batches=(await client.query('SELECT sb.batch_id,sb.quantity-sb.returned_quantity AS available FROM sale_item_batches sb JOIN inventory_batches b ON b.id=sb.batch_id WHERE sb.sale_item_id=$1 AND sb.returned_quantity<sb.quantity AND ($2::uuid IS NULL OR sb.batch_id=$2) ORDER BY b.expires_on NULLS LAST,b.created_at,b.id FOR UPDATE OF sb',[item.id,line.batchId])).rows;
    let remaining=baseQty;
    for(const batch of batches){if(remaining<=0)break;const qty=Math.min(remaining,Number(batch.available));await postInventoryMovement(client,{warehouseId:sale.warehouse_id,productId:item.product_id,unitId:item.unit_id,quantity:qty/factor,unitCost:Number(item.unit_cost),direction:'IN',movementType:'SALE_RETURN',batchId:batch.batch_id,referenceType:'sale_return',referenceId:record.id,actorId:actor.id});await client.query('UPDATE sale_item_batches SET returned_quantity=returned_quantity+$3 WHERE sale_item_id=$1 AND batch_id=$2',[item.id,batch.batch_id,qty]);remaining=Number((remaining-qty).toFixed(6));}
    if(remaining>0)throw new Error('VALIDATION:Original batch allocation is unavailable; return as non-resellable or reconcile its lot before restocking.');
   }else await postInventoryMovement(client,{warehouseId:sale.warehouse_id,productId:item.product_id,variantId:item.variant_id,unitId:item.unit_id,quantity:line.quantity,unitCost:Number(item.unit_cost),direction:'IN',movementType:'SALE_RETURN',referenceType:'sale_return',referenceId:record.id,actorId:actor.id});
  }
  const remaining=Number((await client.query("SELECT SUM(si.quantity-COALESCE((SELECT SUM(ri.quantity) FROM return_items ri JOIN returns r ON r.id=ri.return_id WHERE ri.sale_item_id=si.id AND r.status='COMPLETED'),0)) AS quantity FROM sale_items si WHERE si.sale_id=$1",[saleId])).rows[0].quantity);
  if(remaining===0)await client.query("UPDATE sales SET status='RETURNED' WHERE id=$1",[saleId]);
  // Restore any used reward coupon points BEFORE clawing back earned points so
  // restored points cannot escape reversal when balance was temporarily 0.
  if(remaining===0){const coupon=(await client.query("SELECT * FROM reward_coupons WHERE sale_id=$1 AND status='USED' FOR UPDATE",[saleId])).rows[0];if(coupon){const account=await loyaltyAccount(client,coupon.branch_id,coupon.customer_id);await client.query('UPDATE loyalty_accounts SET balance=balance+$2 WHERE id=$1',[account.id,coupon.points_spent]);await client.query("UPDATE reward_coupons SET status='CANCELLED' WHERE id=$1",[coupon.id]);await client.query("INSERT INTO loyalty_movements(account_id,points,kind,reference_id) VALUES($1,$2,'REFUND_REWARD',$3)",[account.id,coupon.points_spent,coupon.id]);}}
  await reversePoints(client,saleId,record.id);
  await postJournal(client,{branchId:sale.branch_id,actorId:actor.id,source:'sale_return',sourceId:record.id,memo:record.return_number,lines:[{code:'SYS-SALES',debit:amount(total-tax)},{code:'SYS-VAT',debit:tax},{code:'SYS-AR',credit:arCredited},{code:disputedAccountCode,credit:disputedCredited},{code:paymentAccount(method),credit:refund}]});
  await client.query("INSERT INTO audit_logs(user_id,action,entity_type,entity_id,after_data) VALUES($1,'SALE_RETURN_COMPLETED','sale_return',$2,$3)",[actor.id,record.id,JSON.stringify({saleId,total,credited,refund,method})]);
  await client.query("UPDATE device_warranties SET status='VOID' WHERE sale_item_id=ANY($1::uuid[])",[lines.map(line=>line.id)]);
  return{id:record.id,returnNumber:record.return_number,total,creditTotal:credited,refundTotal:refund,refundMethod:method,status:'COMPLETED'};
 };
 return existingClient?work(existingClient):transaction(client=>idempotentOperation(client,actor.id,body.requestKey,'sale-return',body,()=>work(client)));
}

export async function approveSaleReturn(body:Record<string,any>,actor:Actor){
 const returnId=requiredUuid(body?.returnId||body?.id,'Return');
 return transaction(async(client)=>{
  const record=(await client.query("SELECT * FROM returns WHERE id=$1 FOR UPDATE",[returnId])).rows[0];
  if(!record)throw new Error('VALIDATION:Return not found.');
  if(record.status!=='DRAFT')throw new Error('VALIDATION:This return is already finalized or void.');
  assertActorBranch(actor,record.branch_id);
  const items=(await client.query('SELECT sale_item_id,quantity,condition FROM return_items WHERE return_id=$1 ORDER BY sale_item_id',[record.id])).rows;
  // A draft is a proposal, not a reservation of stock or refund entitlement.
  // Reuse the complete posting path under its sale lock so intervening returns,
  // collections, bundles and batch allocations are handled exactly as a fresh return.
  const result=await postSaleReturn({saleId:record.sale_id,refundMethod:record.refund_method,notes:record.notes,
   items:items.map(item=>({saleItemId:item.sale_item_id,quantity:Number(item.quantity),condition:item.condition}))},actor,client,record);
  await client.query("INSERT INTO audit_logs(user_id,action,entity_type,entity_id,after_data) VALUES($1,'SALE_RETURN_APPROVED','sale_return',$2,$3)",[actor.id,record.id,JSON.stringify({returnId:record.id,saleId:record.sale_id,total:result.total,refund:result.refundTotal})]);
  return result;
 });
}

export async function voidSaleReturn(body:Record<string,any>,actor:Actor){
 const returnId=requiredUuid(body?.returnId||body?.id,'Return');
 return transaction(async(client)=>{
  const record=(await client.query("SELECT * FROM returns WHERE id=$1 FOR UPDATE",[returnId])).rows[0];
  if(!record)throw new Error('VALIDATION:Return not found.');
  if(record.status!=='DRAFT')throw new Error('VALIDATION:Only draft returns can be voided.');
  assertActorBranch(actor,record.branch_id);
  await client.query("UPDATE returns SET status='VOID' WHERE id=$1",[record.id]);
  await client.query("INSERT INTO audit_logs(user_id,action,entity_type,entity_id,after_data) VALUES($1,'SALE_RETURN_VOIDED','sale_return',$2,$3)",[actor.id,record.id,JSON.stringify({returnId:record.id,saleId:record.sale_id})]);
  return{id:record.id,returnNumber:record.return_number,status:'VOID'};
 });
}
