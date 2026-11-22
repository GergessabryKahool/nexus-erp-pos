import { readJsonObject } from '@/lib/server/http';
import { NextResponse } from 'next/server';
import { assertActorBranch, requirePermission } from '@/lib/server/auth';
import { transaction } from '@/lib/server/db';
import { assertSameOrigin, jsonError, requiredUuid } from '@/lib/server/http';

export async function POST(request:Request){
  try{
    const actor=await requirePermission('products.view');assertSameOrigin(request);const body=await readJsonObject(request);
    const branchId=requiredUuid(body.branchId,'Branch');const productId=requiredUuid(body.productId,'Product');assertActorBranch(actor,branchId);
    const count=Number(body.count);if(!Number.isInteger(count)||count<1||count>500)throw new Error('VALIDATION:Label count must be an integer from 1 to 500.');
    if(body.format !== 'CODE128' && body.format !== 'QR')throw new Error('VALIDATION:Choose CODE128 or QR.');
    const result=await transaction(async client=>{
      const product=(await client.query(`SELECT p.id,p.sku,p.name,COALESCE(b.code,p.sku) AS code,pp.price
        FROM products p LEFT JOIN LATERAL(SELECT code FROM product_barcodes WHERE product_id=p.id AND (unit_id IS NULL OR unit_id=p.sales_unit_id) ORDER BY primary_barcode DESC,created_at LIMIT 1)b ON true
        LEFT JOIN LATERAL(SELECT price FROM product_prices WHERE product_id=p.id AND unit_id=p.sales_unit_id AND (branch_id=$2 OR branch_id IS NULL) AND effective_from<=now() AND (effective_to IS NULL OR effective_to>now()) ORDER BY (branch_id IS NOT NULL) DESC,effective_from DESC LIMIT 1)pp ON true
        WHERE p.id=$1 AND p.archived_at IS NULL`,[productId,branchId])).rows[0];
      if(!product)throw new Error('VALIDATION:Active product was not found.');
      if(body.format==='CODE128'&&!/^[\x20-\x7e]{1,120}$/.test(product.code))throw new Error('VALIDATION:This code requires QR format.');
      const batch=(await client.query('INSERT INTO label_batches(branch_id,product_id,label_count,format,created_by) VALUES($1,$2,$3,$4,$5) RETURNING id',[branchId,productId,count,body.format,actor.id])).rows[0];
      await client.query("INSERT INTO audit_logs(user_id,action,entity_type,entity_id,after_data) VALUES($1,'LABEL_BATCH_PREPARED','label_batch',$2,$3)",[actor.id,batch.id,JSON.stringify({count,productId,format:body.format})]);
      return{id:batch.id,product,count,format:body.format};
    });return NextResponse.json(result,{status:201});
  }catch(error){return jsonError(error);}
}
