import type { PoolClient } from 'pg';
import { transaction } from '@/lib/server/db';
import { calculatePrice } from '@/lib/domain/pricing';
import { consumeProduct, snapshotRecipe, type Ingredient } from '@/lib/domain/fulfillment';
import { validateSaleInput } from '@/lib/domain/validation';
import { createHash } from 'node:crypto';
import { amount, paymentAccount, postJournal } from '@/lib/domain/ledger';
import { earnPoints, spendGiftCard } from '@/lib/domain/crm';
import { allocateDiscount } from '@/lib/domain/ticket';
import { validateBundleDeviceScan } from '@/lib/domain/bundles';
import { assertQuantityForUnit } from '@/lib/domain/units';
import { ConflictError, ValidationError } from '@/lib/server/errors';

export type SaleInput = {
  requestKey?: string; branchId:string;warehouseId:string;shiftId?:string|null;
  channel?:'POS'|'ONLINE';externalPlatform?:string|null;externalOrderReference?:string|null;
  tipTotal?:number;shippingTotal?:number;expectedTotal?:number;customerId?:string|null;couponId?:string|null;notes?:string;
  items:Array<{productId:string;variantId?:string|null;unitId:string;quantity:number;discount?:number; quote?:{unitPrice:number;unitCost:number;taxRate:number};sourceItemId?:string;recipeSnapshot?:Ingredient[]|null;deviceScan?:string}>;
  payments:Array<{method:'CASH'|'CARD'|'BANK'|'WALLET'|'CREDIT'|'GIFT'|'COURIER';amount:number;reference?:string}>;
  // Internal settlement fields; public sale routes do not accept them.
  stockAlreadyPosted?:boolean;restaurantOrderId?:string;onlineOrderId?:string;checkoutContextHash?:string;
};

export async function completeSale(input:SaleInput,actorId:string,existingClient?:PoolClient){
  validateSaleInput(input);
  const tipTotal=amount(input.tipTotal??0);
  if(!Number.isFinite(tipTotal)||tipTotal<0)throw new Error('VALIDATION:Invalid tip.');
  const shippingTotal=amount(input.shippingTotal??0);
  if(!Number.isFinite(shippingTotal)||shippingTotal<0)throw new Error('VALIDATION:Invalid delivery charge.');
  const work=async(client:PoolClient)=>{
    const requestHash=createHash('sha256').update(JSON.stringify(input)).digest('hex');
    if(input.requestKey){
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[`sale:${actorId}:${input.requestKey}`]);
      const previous=(await client.query('SELECT i.request_hash,s.id,s.sale_number,s.total FROM sale_idempotency i JOIN sales s ON s.id=i.sale_id WHERE i.user_id=$1 AND i.request_key=$2',[actorId,input.requestKey])).rows[0];
      if(previous){if(previous.request_hash!==requestHash)throw new ConflictError('Checkout key already used for a different sale.');return{id:previous.id as string,saleNumber:previous.sale_number as string,total:Number(previous.total)};}
    }
    if(!(await client.query('SELECT 1 FROM warehouses WHERE id=$1 AND branch_id=$2 AND active FOR KEY SHARE',[input.warehouseId,input.branchId])).rowCount)throw new Error('VALIDATION:Warehouse must belong to the selected branch.');
    if(input.shiftId&&!(await client.query("SELECT s.id FROM shifts s JOIN cash_registers r ON r.id=s.cash_register_id WHERE s.id=$1 AND s.user_id=$2 AND s.status='OPEN' AND r.branch_id=$3 FOR UPDATE OF s",[input.shiftId,actorId,input.branchId])).rowCount)throw new Error('VALIDATION:Select your own open shift in this branch.');
    if(input.channel==='ONLINE'&&(await client.query("SELECT 1 FROM sales WHERE channel='ONLINE' AND lower(external_platform)=lower($1) AND lower(external_order_reference)=lower($2)",[input.externalPlatform,input.externalOrderReference])).rowCount)throw new Error('VALIDATION:This external online order has already been recorded.');
    const policy=(await client.query("SELECT value FROM settings WHERE key='application' AND branch_id IS NULL")).rows[0]?.value||{};
    if(policy.customerRequired&&!input.customerId)throw new Error('VALIDATION:A customer is required by the sales policy.');
    if(policy.allowCredit===false&&input.payments.some(payment=>payment.method==='CREDIT'))throw new Error('VALIDATION:Credit sales are disabled.');
    let group:string|null=null;
    if(input.customerId){
      const customer=(await client.query('SELECT group_code,credit_limit FROM customers WHERE id=$1 AND active FOR UPDATE',[input.customerId])).rows[0];
      if(!customer)throw new Error('VALIDATION:Active customer was not found.');group=customer.group_code;
      const credit=input.payments.filter(payment=>payment.method==='CREDIT').reduce((sum,payment)=>sum+payment.amount,0);
      if(credit>0){const outstanding=Number((await client.query("SELECT COALESCE(SUM(total-paid_total-credit_total),0) AS amount FROM customer_invoices WHERE customer_id=$1 AND status IN ('UNPAID','PARTIAL')",[input.customerId])).rows[0].amount);if(amount(outstanding+credit)>Number(customer.credit_limit))throw new Error('VALIDATION:Customer credit limit exceeded.');}
    }
    const coupon=input.couponId?(await client.query("SELECT * FROM reward_coupons WHERE id=$1 AND branch_id=$2 AND customer_id=$3 AND status='AVAILABLE' FOR UPDATE",[input.couponId,input.branchId,input.customerId||null])).rows[0]:null;
    if(input.couponId&&!coupon)throw new Error('VALIDATION:Reward coupon is unavailable for this customer and branch.');
    if(coupon&&input.items.some(item=>Number(item.discount)>0))throw new Error('VALIDATION:Reward coupons cannot be combined with a manual discount.');
    const calculated=[];
    for(const item of input.items){
      const unitRow=(await client.query<{dimension:string;decimal_precision:number}>('SELECT dimension,decimal_precision FROM units WHERE id=$1',[item.unitId])).rows[0];
      if(!unitRow)throw new ValidationError('Selected unit was not found.');
      assertQuantityForUnit(item.quantity,{dimension:unitRow.dimension,decimalPrecision:Number(unitRow.decimal_precision)},'Sale quantity');
      const quote=input.stockAlreadyPosted&&item.quote?item.quote:await calculatePrice(client,item.productId,item.unitId,input.branchId,group);
      if(!input.stockAlreadyPosted){
        const productRow=(await client.query<{device_details:Record<string,unknown>}>('SELECT device_details FROM products WHERE id=$1 FOR SHARE',[item.productId])).rows[0];
        if(productRow)validateBundleDeviceScan([{deviceDetails:productRow.device_details}],item.quantity,item.deviceScan);
        if(item.deviceScan?.trim()){
          const normalizedScan=item.deviceScan.trim().toUpperCase();
          await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['device-scan:'+normalizedScan]);
          const alreadySold=(await client.query(`SELECT si.id FROM sale_items si JOIN sales s ON s.id=si.sale_id WHERE upper(trim(COALESCE(si.device_scan,'')))=$1 AND s.status='COMPLETED' AND COALESCE((SELECT SUM(ri.quantity) FROM return_items ri JOIN returns r ON r.id=ri.return_id WHERE ri.sale_item_id=si.id AND r.status='COMPLETED'),0)<si.quantity LIMIT 1 FOR SHARE OF si`,[normalizedScan])).rowCount;
          if(alreadySold)throw new Error('VALIDATION:This serial number or IMEI has already been sold and has not been returned.');
        }
      }
      const bundle=Boolean((await client.query("SELECT 1 FROM recipes WHERE product_id=$1 AND active AND kind='BUNDLE' FOR SHARE",[item.productId])).rowCount);
      if(bundle){
        if(input.channel==='ONLINE')throw new Error('VALIDATION:Bundle offers can currently be sold from the POS only.');
        if(!Number.isInteger(item.quantity))throw new Error('VALIDATION:Bundle quantity must be a whole number.');
        const recipe=await snapshotRecipe(client,item.productId,item.unitId);
        if(!recipe?.length)throw new Error('VALIDATION:This bundle has no active components.');
        const components=(await client.query('SELECT device_details FROM products WHERE id=ANY($1::uuid[])',[recipe.map(line=>line.productId)])).rows;
        validateBundleDeviceScan(components.map(component=>({deviceDetails:component.device_details})),item.quantity,item.deviceScan);
      }
      const gross=amount(quote.unitPrice*item.quantity);
      if(quote.unitPrice>0&&gross<=0)throw new ValidationError('Quantity is too small for the item price.');
      calculated.push({...item,bundleSnapshot:bundle,unitPrice:quote.unitPrice,unitCost:quote.unitCost,taxRate:quote.taxRate,gross,discount:amount(item.discount||0),tax:0,total:0});
    }
    const subtotal=amount(calculated.reduce((sum,item)=>sum+item.gross,0));
    if(coupon){
      if(Number(coupon.amount)>=subtotal)throw new Error('VALIDATION:Ticket subtotal must exceed the coupon value; unused reward value is not discarded.');
      const discounts=allocateDiscount(calculated.map(item=>item.gross),Number(coupon.amount));calculated.forEach((item,index)=>{item.discount=discounts[index];});
    }
    for(const item of calculated){if(item.discount>item.gross)throw new Error('VALIDATION:Discount exceeds the line value.');item.tax=amount((item.gross-item.discount)*item.taxRate/100);item.total=amount(item.gross-item.discount+item.tax);}
    const discountTotal=amount(calculated.reduce((sum,item)=>sum+item.discount,0));
    if(!coupon&&policy.maxDiscount!==undefined&&subtotal>0&&discountTotal/subtotal*100>Number(policy.maxDiscount)+0.0001)throw new Error('VALIDATION:Discount exceeds the configured maximum.');
    const taxTotal=amount(calculated.reduce((sum,item)=>sum+item.tax,0));
    const total=amount(calculated.reduce((sum,item)=>sum+item.total,0)+tipTotal+shippingTotal);
    if(input.expectedTotal!==undefined&&(!Number.isFinite(input.expectedTotal)||Math.abs(input.expectedTotal-total)>0.01))throw new Error('VALIDATION:Ticket total does not match server prices and taxes.');
    const paid=amount(input.payments.reduce((sum,payment)=>sum+amount(payment.amount),0));
    if(paid!==total)throw new Error('VALIDATION:Payment total must equal the sale total.');
    const sale=(await client.query<{id:string;sale_number:string}>("INSERT INTO sales(sale_number,branch_id,warehouse_id,customer_id,shift_id,channel,external_platform,external_order_reference,subtotal,discount_total,tax_total,tip_total,total,notes,completed_at,created_by,restaurant_order_id,receipt_settings) VALUES('SAL-'||gen_random_uuid(),$1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,now(),$14,$15,$16) RETURNING id,sale_number",[input.branchId,input.warehouseId,input.customerId||null,input.shiftId||null,input.channel||'POS',input.externalPlatform||null,input.externalOrderReference||null,subtotal,discountTotal,taxTotal,tipTotal,total,input.notes||null,actorId,input.restaurantOrderId||null,JSON.stringify({company:policy.company||'Nexus POS',receiptFooter:policy.receiptFooter||'',taxNumber:policy.taxNumber||'',commercialRegister:policy.commercialRegister||'',phone:policy.phone||'',address:policy.address||'',showLogoOnReceipts:policy.showLogoOnReceipts!==false})])).rows[0];
    for(const item of calculated){
      const sourceItemId=crypto.randomUUID();
      const movement=input.stockAlreadyPosted?null:await consumeProduct(client,{warehouseId:input.warehouseId,productId:item.productId,variantId:item.variantId,unitId:item.unitId,quantity:item.quantity,referenceType:'sale_item',referenceId:sourceItemId,actorId});
      const itemId=(await client.query('INSERT INTO sale_items(id,sale_id,product_id,variant_id,unit_id,quantity,unit_price,unit_cost,discount_total,tax_total,line_total,recipe_snapshot,bundle_snapshot,device_scan) VALUES($14,$1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING id',[sale.id,item.productId,item.variantId||null,item.unitId,item.quantity,item.unitPrice,movement?.unitCost??item.unitCost,item.discount,item.tax,item.total,JSON.stringify(movement?.recipe||item.recipeSnapshot||null),item.bundleSnapshot,item.deviceScan||null,sourceItemId]) ).rows[0].id;
      if(input.stockAlreadyPosted&&item.sourceItemId){const batches=(await client.query("SELECT bm.batch_id,-bm.quantity AS quantity FROM inventory_batch_movements bm JOIN inventory_movements m ON m.id=bm.movement_id WHERE m.reference_type='restaurant_order_item' AND m.reference_id=$1 AND m.product_id=$2 AND m.movement_type='SALE_ISSUE'",[item.sourceItemId,item.productId])).rows;for(const batch of batches)await client.query('INSERT INTO sale_item_batches(sale_item_id,batch_id,quantity) VALUES($1,$2,$3)',[itemId,batch.batch_id,batch.quantity]);}
      if(input.onlineOrderId&&item.sourceItemId){const batches=(await client.query("SELECT bm.batch_id,SUM(-bm.quantity) AS quantity FROM inventory_batch_movements bm JOIN inventory_movements m ON m.id=bm.movement_id WHERE m.reference_type='online_order_item' AND m.reference_id=$1 AND m.product_id=$2 AND m.movement_type='SALE_ISSUE' GROUP BY bm.batch_id",[item.sourceItemId,item.productId])).rows;for(const batch of batches)await client.query('INSERT INTO sale_item_batches(sale_item_id,batch_id,quantity) VALUES($1,$2,$3)',[itemId,batch.batch_id,batch.quantity]);}
      await client.query('UPDATE sale_items si SET product_name=p.name,sku_snapshot=p.sku,unit_name=u.name FROM products p,units u WHERE si.id=$1 AND p.id=si.product_id AND u.id=si.unit_id',[itemId]);
      for(const batch of movement?.batches||[])await client.query('INSERT INTO sale_item_batches(sale_item_id,batch_id,quantity) VALUES($1,$2,$3)',[itemId,batch.batchId,batch.quantity]);
    }
    for(const payment of input.payments){
      const gift=payment.method==='GIFT'?await spendGiftCard(client,input.branchId,payment.reference||'',amount(payment.amount),sale.id):null;
      await client.query('INSERT INTO sale_payments(sale_id,method,amount,reference,gift_card_id) VALUES($1,$2,$3,$4,$5)',[sale.id,payment.method,amount(payment.amount),gift?.masked_code||payment.reference||null,gift?.id||null]);
    }
    const cash=amount(input.payments.filter(payment=>payment.method==='CASH').reduce((sum,payment)=>sum+payment.amount,0));
    if(cash>0){
      const shift=(await client.query('UPDATE shifts SET expected_cash=expected_cash+$2 WHERE id=$1 RETURNING cash_register_id',[input.shiftId,cash])).rows[0];
      await client.query("INSERT INTO cash_movements(cash_register_id,shift_id,movement_type,amount,reference_type,reference_id,created_by) VALUES($1,$2,'SALE',$3,'sale',$4,$5)",[shift.cash_register_id,input.shiftId,cash,sale.id,actorId]);
    }
    const credit=amount(input.payments.filter(payment=>payment.method==='CREDIT').reduce((sum,payment)=>sum+payment.amount,0));
    if(credit>0)await client.query("INSERT INTO customer_invoices(invoice_number,customer_id,branch_id,sale_id,invoice_date,total,created_by) VALUES('AR-'||gen_random_uuid(),$1,$2,$3,(now() AT TIME ZONE 'Africa/Cairo')::date,$4,$5)",[input.customerId,input.branchId,sale.id,credit,actorId]);
    if(coupon)await client.query("UPDATE reward_coupons SET status='USED',sale_id=$2 WHERE id=$1",[coupon.id,sale.id]);
    await earnPoints(client,input.branchId,input.customerId,sale.id,amount(subtotal-discountTotal));
    if(shippingTotal)await client.query('UPDATE sales SET shipping_total=$2 WHERE id=$1',[sale.id,shippingTotal]);
    await postJournal(client,{branchId:input.branchId,actorId,source:'sale',sourceId:sale.id,memo:sale.sale_number,lines:[...input.payments.map(payment=>({code:paymentAccount(payment.method),debit:amount(payment.amount)})),{code:'SYS-SALES',credit:amount(total-taxTotal-tipTotal-shippingTotal)},{code:'SYS-VAT',credit:taxTotal},{code:'SYS-TIPS',credit:tipTotal},{code:'SYS-SHIPPING',credit:shippingTotal}]});
    await client.query("INSERT INTO audit_logs(user_id,action,entity_type,entity_id,after_data) VALUES($1,'SALE_COMPLETED','sale',$2,$3)",[actorId,sale.id,JSON.stringify({saleNumber:sale.sale_number,total})]);
    const result={id:sale.id,saleNumber:sale.sale_number,total};
    if(input.requestKey)await client.query('INSERT INTO sale_idempotency(user_id,request_key,request_hash,sale_id) VALUES($1,$2,$3,$4)',[actorId,input.requestKey,requestHash,sale.id]);
    return result;
  };
  return existingClient?work(existingClient):transaction(work);
}

