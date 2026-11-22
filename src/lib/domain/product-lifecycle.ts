import type { PoolClient } from 'pg';
import { transaction } from '@/lib/server/db';
import { idempotentOperation } from '@/lib/domain/requests';

type ProductIdentity = { id:string; name:string; sku:string; archivedAt:Date|null };

async function productUsage(client:PoolClient,id:string) {
  // Catalogue metadata may cascade on deletion. Operating records must survive,
  // including ingredients copied into restaurant order JSON snapshots.
  return (await client.query<Record<string,boolean>>(`SELECT
    EXISTS(SELECT 1 FROM inventory_balances WHERE product_id=$1::uuid AND (quantity<>0 OR reserved_quantity<>0)) AS stock,
    EXISTS(SELECT 1 FROM inventory_movements WHERE product_id=$1::uuid) AS movements,
    (EXISTS(SELECT 1 FROM sale_items WHERE product_id=$1::uuid) OR EXISTS(SELECT 1 FROM return_items WHERE product_id=$1::uuid)) AS sales,
    (EXISTS(SELECT 1 FROM purchase_order_items WHERE product_id=$1::uuid) OR EXISTS(SELECT 1 FROM goods_receipt_items WHERE product_id=$1::uuid)) AS purchases,
    EXISTS(SELECT 1 FROM stock_transfer_items WHERE product_id=$1::uuid) AS transfers,
    EXISTS(SELECT 1 FROM online_order_items WHERE product_id=$1::uuid) AS online,
    (EXISTS(SELECT 1 FROM device_inspections WHERE product_id=$1::uuid) OR EXISTS(SELECT 1 FROM device_warranties WHERE product_id=$1::uuid) OR EXISTS(SELECT 1 FROM device_external_reviews WHERE product_id=$1::uuid)) AS device_records,
    EXISTS(SELECT 1 FROM restaurant_order_items WHERE product_id=$1::uuid OR recipe_snapshot @> jsonb_build_array(jsonb_build_object('productId',$1::text))) AS restaurant,
    (EXISTS(SELECT 1 FROM recipes WHERE product_id=$1::uuid) OR EXISTS(SELECT 1 FROM recipe_items WHERE ingredient_product_id=$1::uuid)
      OR EXISTS(SELECT 1 FROM restaurant_modifiers WHERE product_id=$1::uuid OR ingredient_product_id=$1::uuid)) AS recipes,
    (EXISTS(SELECT 1 FROM stock_counts WHERE product_id=$1::uuid) OR EXISTS(SELECT 1 FROM inventory_reservations WHERE product_id=$1::uuid)) AS counts,
    EXISTS(SELECT 1 FROM inventory_batches WHERE product_id=$1::uuid) AS batches,
    EXISTS(SELECT 1 FROM label_batches WHERE product_id=$1::uuid) AS labels`,[id])).rows[0];
}

async function identity(client:PoolClient,id:string,lock=false) {
  const row=(await client.query<ProductIdentity>(`SELECT id,name,sku,archived_at AS "archivedAt" FROM products WHERE id=$1${lock?' FOR UPDATE':''}`,[id])).rows[0];
  if(!row)throw new Error('VALIDATION:المنتج غير موجود. حدّث قائمة المنتجات.');
  return row;
}

export async function previewProductRemoval(id:string) {
  return transaction(async client=>{
    const product=await identity(client,id);
    const usage=await productUsage(client,id);
    const reasons=Object.keys(usage).filter(key=>usage[key]);
    return {product,reasons,outcome:reasons.length?'ARCHIVED' as const:'DELETED' as const};
  });
}

export async function changeProductLifecycle(input:{id:string;action:'delete'|'restore';expectedOutcome:'DELETED'|'ARCHIVED'|'RESTORED';requestKey:string},actorId:string) {
  return transaction(client=>idempotentOperation(client,actorId,input.requestKey,'product-lifecycle',input,async()=>{
    // Lock the parent before checking references; concurrent FK inserts must wait.
    const product=await identity(client,input.id,true);
    if(input.action==='restore') {
      if(input.expectedOutcome!=='RESTORED')throw new Error('VALIDATION:راجع العملية المطلوبة.');
      if(!product.archivedAt)throw new Error('VALIDATION:المنتج نشط بالفعل. حدّث القائمة.');
      await client.query('UPDATE products SET archived_at=NULL,updated_by=$2,updated_at=now() WHERE id=$1',[input.id,actorId]);
      await client.query("INSERT INTO audit_logs(user_id,action,entity_type,entity_id,before_data,after_data) VALUES($1,'PRODUCT_RESTORED','product',$2,$3,$4)",[actorId,input.id,JSON.stringify(product),JSON.stringify({archivedAt:null})]);
      return {id:input.id,outcome:'RESTORED' as const,name:product.name};
    }
    const usage=await productUsage(client,input.id);
    if((await client.query("SELECT 1 FROM recipe_items ri JOIN recipes r ON r.id=ri.recipe_id WHERE ri.ingredient_product_id=$1 AND r.active AND r.kind='BUNDLE' LIMIT 1",[input.id])).rowCount){
      throw new Error('VALIDATION:Remove this product from active bundle offers before archiving it.');
    }
    const reasons=Object.keys(usage).filter(key=>usage[key]);
    const outcome=reasons.length?'ARCHIVED' as const:'DELETED' as const;
    if(input.expectedOutcome!==outcome)throw new Error('VALIDATION:تغيّر استخدام المنتج بعد فتح التأكيد. اضغط «إعادة الفحص» لمراجعة العملية.');
    if(outcome==='ARCHIVED') {
      if(product.archivedAt)throw new Error('VALIDATION:المنتج مؤرشف بالفعل وله سجلات تمنع الحذف النهائي.');
      await client.query('UPDATE products SET archived_at=now(),updated_by=$2,updated_at=now() WHERE id=$1',[input.id,actorId]);
    } else {
      await client.query('DELETE FROM inventory_balances WHERE product_id=$1::uuid AND quantity=0 AND reserved_quantity=0',[input.id]);
      await client.query('DELETE FROM product_prices WHERE product_id=$1::uuid',[input.id]);
      await client.query('DELETE FROM products WHERE id=$1',[input.id]);
    }
    await client.query('INSERT INTO audit_logs(user_id,action,entity_type,entity_id,before_data,after_data) VALUES($1,$2,\'product\',$3,$4,$5)',[actorId,`PRODUCT_${outcome}`,input.id,JSON.stringify(product),JSON.stringify({outcome,reasons})]);
    return {id:input.id,outcome,name:product.name};
  }));
}
