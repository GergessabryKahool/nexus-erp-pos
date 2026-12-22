import { transaction } from '@/lib/server/db';
import { calculatePrice } from '@/lib/domain/pricing';
import { postInventoryMovement } from '@/lib/domain/inventory';
import { amount } from '@/lib/domain/ledger';
import { nonNegativeNumber } from '@/lib/domain/validation';
import { snapshotRecipe, consumeProduct, type Ingredient } from '@/lib/domain/fulfillment';
import { completeSale, type SaleInput } from '@/lib/domain/sales';
import { assertActorBranch, type Actor } from '@/lib/server/auth';
import { idempotentOperation } from '@/lib/domain/requests';
import { boundedText, enumValue, finiteNumber, inputObject, optionalUuid, strictFields } from '@/lib/domain/request-validation';
import { assertQuantityForUnit, MAX_MONETARY_AMOUNT } from '@/lib/domain/units';

const transitions: Record<string, string[]> = {
  NEW: ['CONFIRMED', 'CANCELLED'], CONFIRMED: ['PREPARING', 'CANCELLED'], PREPARING: ['READY', 'CANCELLED'],
  READY: ['SERVED', 'OUT_FOR_DELIVERY', 'COMPLETED'], SERVED: ['COMPLETED'], OUT_FOR_DELIVERY: ['COMPLETED', 'CANCELLED'],
  COMPLETED: [], CANCELLED: []
};

export function canRestaurantOrderTransition(currentStatus: string, nextStatus: string): boolean {
  return transitions[currentStatus]?.includes(nextStatus) ?? false;
}

export function restaurantStages(){return Object.entries(transitions).map(([status,next])=>({id:status,status,next}));}

export async function createRestaurantOrder(input: { requestKey:string;branchId: string;warehouseId?:string|null; tableId?: string | null; customerId?: string | null; orderType: 'DINE_IN' | 'TAKEAWAY' | 'DELIVERY'; items: Array<{ productId: string; variantId?: string | null; quantity: number;modifierIds?:string[] }> }, actorId: string) {
  if (!input.items.length) throw new Error('VALIDATION:Restaurant order requires items.');
  if (!(['DINE_IN', 'TAKEAWAY', 'DELIVERY'] as string[]).includes(input.orderType)) {
    throw new Error('VALIDATION:Restaurant order type is invalid.');
  }
  if (input.orderType === 'DINE_IN' && !input.tableId) throw new Error('VALIDATION:A dine-in order requires a table.');
  if (input.orderType !== 'DINE_IN' && input.tableId) throw new Error('VALIDATION:Only dine-in orders may specify a table.');
  return transaction(client => idempotentOperation(client,actorId,input.requestKey,'restaurant_order',input,async()=>{
    const warehouse=(await client.query('SELECT id FROM warehouses WHERE branch_id=$1 AND active AND ($2::uuid IS NULL OR id=$2) ORDER BY code LIMIT 1',[input.branchId,input.warehouseId||null])).rows[0];
    if(!warehouse)throw new Error('VALIDATION:Choose an active warehouse in this restaurant branch.');
    if(input.items.length>100)throw new Error('VALIDATION:Restaurant order is limited to 100 lines.');
    let customerGroup: string | null = null;
    if (input.customerId) {
      const customerRow = (await client.query<{ group_code: string | null }>('SELECT group_code FROM customers WHERE id=$1 AND active', [input.customerId])).rows[0];
      if (!customerRow) throw new Error('VALIDATION:Active customer was not found.');
      customerGroup = customerRow.group_code;
    }
    if (input.tableId) {
      const table = await client.query(
        `SELECT id FROM restaurant_tables
         WHERE id = $1 AND branch_id = $2 AND status IN ('AVAILABLE','OCCUPIED')
         FOR UPDATE`,
        [input.tableId, input.branchId],
      );
      if (!table.rows[0]) throw new Error('VALIDATION:Table is not available for this branch.');
    }
    const order = await client.query<{ id: string; order_number: string }>(`
      INSERT INTO restaurant_orders (order_number, branch_id, table_id, customer_id, order_type, created_by)
      VALUES ('ORD-' || to_char(clock_timestamp(), 'YYYYMMDDHH24MISSMS') || '-' || substr(replace(gen_random_uuid()::text, '-', ''),1,8),$1,$2,$3,$4,$5) RETURNING id, order_number`,
      [input.branchId, input.tableId ?? null, input.customerId ?? null, input.orderType, actorId]);
    let subtotal = 0;
    let taxTotal = 0;
    await client.query('UPDATE restaurant_orders SET warehouse_id=$2 WHERE id=$1',[order.rows[0].id,warehouse.id]);
    for (const item of input.items) {
      if (!Number.isFinite(item.quantity) || item.quantity <= 0) throw new Error('VALIDATION:Restaurant order quantities must be greater than zero.');
      const unit = await client.query<{ sales_unit_id: string | null; inventory_unit_id: string;track_inventory:boolean;dimension:string;decimal_precision:number }>('SELECT p.sales_unit_id, p.inventory_unit_id, p.track_inventory, u.dimension, u.decimal_precision FROM products p JOIN units u ON u.id = COALESCE(p.sales_unit_id, p.inventory_unit_id) WHERE p.id = $1 AND p.archived_at IS NULL', [item.productId]);
      if (!unit.rows[0]) throw new Error('VALIDATION:Restaurant item product was not found.');
      assertQuantityForUnit(item.quantity, { dimension: unit.rows[0].dimension, decimalPrecision: Number(unit.rows[0].decimal_precision) }, 'Order quantity');
      if (item.variantId && !(await client.query('SELECT 1 FROM product_variants WHERE id=$1 AND product_id=$2 AND active=true', [item.variantId, item.productId])).rowCount) {
        throw new Error('VALIDATION:Variant does not belong to this product.');
      }
      const quote = await calculatePrice(client, item.productId, unit.rows[0].sales_unit_id ?? unit.rows[0].inventory_unit_id, input.branchId, customerGroup);
      const ids=item.modifierIds||[];if(!Array.isArray(ids)||ids.length>20||new Set(ids).size!==ids.length)throw new Error('VALIDATION:Invalid modifier selection.');
      const modifiers=ids.length?(await client.query('SELECT * FROM restaurant_modifiers WHERE id=ANY($1::uuid[]) AND product_id=$2 AND active ORDER BY id',[ids,item.productId])).rows:[];
      if(modifiers.length!==ids.length)throw new Error('VALIDATION:A selected modifier is unavailable for this product.');
      const unitId=unit.rows[0].sales_unit_id||unit.rows[0].inventory_unit_id;
      let snapshot=await snapshotRecipe(client,item.productId,unitId);
      const extras:Ingredient[]=modifiers.filter(modifier=>modifier.ingredient_product_id).map(modifier=>({productId:modifier.ingredient_product_id,unitId:modifier.ingredient_unit_id,quantity:Number(modifier.ingredient_quantity)}));
      if(extras.length)snapshot=[...(snapshot||(unit.rows[0].track_inventory?[{productId:item.productId,variantId:item.variantId??null,unitId,quantity:1}]:[])),...extras];
      if(snapshot?.length){
        const ingredientIds=[...new Set(snapshot.map(line=>line.productId))].sort();
        const ingredients=await client.query('SELECT id FROM products WHERE id=ANY($1::uuid[]) AND archived_at IS NULL ORDER BY id FOR KEY SHARE',[ingredientIds]);
        if(ingredients.rowCount!==ingredientIds.length)throw new Error('VALIDATION:A recipe ingredient is unavailable. Refresh the menu.');
      }
      const price=amount(quote.unitPrice+modifiers.reduce((sum,modifier)=>sum+Number(modifier.price_delta),0));
      const lineGross=amount(price*item.quantity);
      subtotal=amount(subtotal+lineGross);taxTotal=amount(taxTotal+amount(lineGross*quote.taxRate/100));
      await client.query(`INSERT INTO restaurant_order_items (restaurant_order_id, product_id, variant_id, quantity, unit_price,tax_rate,modifiers,recipe_snapshot,snapshot_version)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,1)`, [order.rows[0].id, item.productId, item.variantId ?? null, item.quantity, price,quote.taxRate,JSON.stringify(modifiers.map(modifier=>({id:modifier.id,name:modifier.name,price:Number(modifier.price_delta)}))),JSON.stringify(snapshot)]);
    }
    await client.query('UPDATE restaurant_orders SET subtotal = $2, tax_total = $3, total = $4 WHERE id = $1', [order.rows[0].id, subtotal, taxTotal, amount(subtotal + taxTotal)]);
    await client.query(`INSERT INTO kitchen_tickets (restaurant_order_id, ticket_number) VALUES ($1,'KDS-' || to_char(clock_timestamp(), 'YYYYMMDDHH24MISSMS') || '-' || substr(replace(gen_random_uuid()::text, '-', ''),1,8))`, [order.rows[0].id]);
    if (input.tableId) await client.query("UPDATE restaurant_tables SET status = 'OCCUPIED' WHERE id = $1", [input.tableId]);
    await client.query(`INSERT INTO restaurant_order_status_history (restaurant_order_id, next_status, changed_by) VALUES ($1,'NEW',$2)`, [order.rows[0].id, actorId]);
    return { ...order.rows[0], orderNumber:order.rows[0].order_number };
  }));
}

export async function transitionRestaurantOrder(orderId: string, nextStatus: string, actorId: string) {
  return transaction(async client => {
    const result = await client.query<{ status: string; branch_id: string; table_id: string | null;warehouse_id:string|null }>('SELECT status, branch_id, table_id,warehouse_id FROM restaurant_orders WHERE id = $1 FOR UPDATE', [orderId]);
    const order = result.rows[0];
    if (!order) throw new Error('VALIDATION:Restaurant order was not found.');
    if (!canRestaurantOrderTransition(order.status, nextStatus)) throw new Error(`VALIDATION:${order.status} cannot transition to ${nextStatus}.`);
    await client.query(`UPDATE restaurant_orders SET status = $2, completed_at = CASE WHEN $2 = 'COMPLETED' THEN now() ELSE completed_at END WHERE id = $1`, [orderId, nextStatus]);
    await client.query(`UPDATE kitchen_tickets SET status = CASE WHEN $2 IN ('CONFIRMED','PREPARING') THEN 'PREPARING' WHEN $2 = 'READY' THEN 'READY' WHEN $2 = 'CANCELLED' THEN 'CANCELLED' ELSE status END,
      started_at = CASE WHEN $2 = 'PREPARING' THEN now() ELSE started_at END, ready_at = CASE WHEN $2 = 'READY' THEN now() ELSE ready_at END
      WHERE restaurant_order_id = $1`, [orderId, nextStatus]);
    if (nextStatus === 'COMPLETED') {
      const warehouse = await client.query<{ id: string }>('SELECT id FROM warehouses WHERE branch_id = $1 AND active = true AND ($2::uuid IS NULL OR id=$2) ORDER BY code LIMIT 1', [order.branch_id,order.warehouse_id]);
      if (!warehouse.rows[0]) throw new Error('VALIDATION:No active warehouse exists for this restaurant branch.');

      await client.query('UPDATE restaurant_orders SET warehouse_id=$2 WHERE id=$1',[orderId,warehouse.rows[0].id]);
      const items=(await client.query('SELECT i.*,COALESCE(p.sales_unit_id,p.inventory_unit_id) AS unit_id FROM restaurant_order_items i JOIN products p ON p.id=i.product_id WHERE restaurant_order_id=$1 ORDER BY i.product_id,i.id',[orderId])).rows;
      for(const item of items){
        const consumed=await consumeProduct(client,{warehouseId:warehouse.rows[0].id,productId:item.product_id,variantId:item.variant_id,unitId:item.unit_id,quantity:Number(item.quantity),actorId,referenceType:'restaurant_order_item',referenceId:item.id,snapshot:item.snapshot_version===1?item.recipe_snapshot:undefined});
        await client.query('UPDATE restaurant_order_items SET consumed_cost=$2,recipe_snapshot=$3,snapshot_version=1 WHERE id=$1',[item.id,consumed.value,JSON.stringify(consumed.recipe)]);
      }
    }
    if (['COMPLETED', 'CANCELLED'].includes(nextStatus) && order.table_id) {
      await client.query('SELECT id FROM restaurant_tables WHERE id = $1 FOR UPDATE', [order.table_id]);
      await client.query(`UPDATE restaurant_tables SET status = 'AVAILABLE' WHERE id = $1
        AND NOT EXISTS (SELECT 1 FROM restaurant_orders WHERE table_id = $1 AND status NOT IN ('COMPLETED','CANCELLED'))`, [order.table_id]);
    }
    await client.query(`INSERT INTO restaurant_order_status_history (restaurant_order_id, previous_status, next_status, changed_by)
      VALUES ($1,$2,$3,$4)`, [orderId, order.status, nextStatus, actorId]);
    await client.query(`INSERT INTO audit_logs (user_id, action, entity_type, entity_id, before_data, after_data)
      VALUES ($1,'RESTAURANT_ORDER_STATUS_CHANGED','restaurant_order',$2,$3,$4)`, [actorId, orderId, JSON.stringify({ status: order.status }), JSON.stringify({ status: nextStatus })]);
    return { id: orderId, previousStatus: order.status, status: nextStatus };
  });
}

export async function releaseRestaurantTable(tableId: string, actorId: string) {
  return transaction(async client => {
    const result = await client.query<{ id: string; status: string }>(
      'SELECT id, status FROM restaurant_tables WHERE id = $1 FOR UPDATE',
      [tableId],
    );
    const table = result.rows[0];
    if (!table) throw new Error('VALIDATION:Restaurant table was not found.');
    if (table.status === 'AVAILABLE') return { id: table.id, status: table.status };
    if (table.status !== 'OCCUPIED') {
      throw new Error('VALIDATION:Only an occupied table can be released.');
    }
    const activeOrders = await client.query(
      `SELECT id FROM restaurant_orders
       WHERE table_id = $1 AND status NOT IN ('COMPLETED','CANCELLED')
       LIMIT 1`,
      [table.id],
    );
    if (activeOrders.rowCount) {
      throw new Error('VALIDATION:Complete or cancel the table orders before releasing the table.');
    }
    await client.query("UPDATE restaurant_tables SET status = 'AVAILABLE' WHERE id = $1", [table.id]);
    await client.query(
      `INSERT INTO audit_logs (user_id, action, entity_type, entity_id, before_data, after_data)
       VALUES ($1, 'RESTAURANT_TABLE_RELEASED', 'restaurant_table', $2, $3, $4)`,
      [actorId, table.id, JSON.stringify({ status: table.status }), JSON.stringify({ status: 'AVAILABLE' })],
    );
    return { id: table.id, status: 'AVAILABLE' };
  });
}


export async function settleRestaurantOrder(orderId:string,rawBody:Record<string,unknown>,actor:Actor){
 const body=inputObject(rawBody,'Restaurant settlement');
 strictFields(body,['requestKey','shiftId','customerId','tipTotal','payments']);
 const requestKey=optionalUuid(body.requestKey,'Restaurant settlement request');
 const shiftId=optionalUuid(body.shiftId,'Shift');
 const customerId=optionalUuid(body.customerId,'Customer');
 const rawTip=nonNegativeNumber(body.tipTotal??0,'Tip');
 if(rawTip>MAX_MONETARY_AMOUNT)throw new Error('VALIDATION:Tip exceeds maximum allowed amount.');
 const tipTotal=amount(rawTip);
 if(!Array.isArray(body.payments)||body.payments.length<1||body.payments.length>10){
  throw new Error('VALIDATION:Restaurant settlement requires 1–10 payments.');
 }
 const payments:SaleInput['payments']=body.payments.map(entry=>{
  const payment=inputObject(entry,'Payment');
  strictFields(payment,['method','amount','reference']);
  if(payment.method==='WALLET'){
   throw new Error('VALIDATION:Wallet payments require a verified wallet transfer and cannot bypass transfer verification.');
  }
  const method=enumValue(payment.method,['CASH','CARD','BANK','CREDIT','GIFT'],'Payment method');
  return{
   method,
   amount:finiteNumber(payment.amount,'Payment amount',0.0001,MAX_MONETARY_AMOUNT),
   reference:boundedText(payment.reference,'Payment reference',256),
  };
 });
 return transaction(async client=>{
  const order=(await client.query('SELECT * FROM restaurant_orders WHERE id=$1 FOR UPDATE',[orderId])).rows[0];
  if(!order)throw new Error('VALIDATION:Order was not found.');assertActorBranch(actor,order.branch_id);
  const previous=(await client.query('SELECT id,sale_number,total FROM sales WHERE restaurant_order_id=$1',[orderId])).rows[0];
  if(previous)return{id:previous.id,saleNumber:previous.sale_number,total:Number(previous.total)};
  if(order.status!=='COMPLETED'||!order.warehouse_id)throw new Error('VALIDATION:Complete the restaurant order before settling it.');
  const items=(await client.query('SELECT i.*,COALESCE(p.sales_unit_id,p.inventory_unit_id) AS unit_id FROM restaurant_order_items i JOIN products p ON p.id=i.product_id WHERE i.restaurant_order_id=$1 ORDER BY i.id',[orderId])).rows;
  const shift=(await client.query("SELECT s.id FROM shifts s JOIN cash_registers r ON r.id=s.cash_register_id WHERE s.user_id=$1 AND s.status='OPEN' AND r.branch_id=$2 ORDER BY s.opened_at DESC LIMIT 1",[actor.id,order.branch_id])).rows[0];
  return completeSale({requestKey:requestKey||undefined,branchId:order.branch_id,warehouseId:order.warehouse_id,shiftId:shiftId||shift?.id||null,customerId:order.customer_id||customerId||null,restaurantOrderId:orderId,stockAlreadyPosted:true,expectedTotal:Number(order.total)+tipTotal,tipTotal,notes:order.order_number,
    items:items.map(item=>({productId:item.product_id,variantId:item.variant_id,unitId:item.unit_id,quantity:Number(item.quantity),sourceItemId:item.id,recipeSnapshot:item.recipe_snapshot,quote:{unitPrice:Number(item.unit_price),taxRate:Number(item.tax_rate),unitCost:Number(item.consumed_cost)/Number(item.quantity)}})),
    payments},actor.id,client);
 });
}
