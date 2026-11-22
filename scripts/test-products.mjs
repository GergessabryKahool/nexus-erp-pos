import assert from 'node:assert/strict';
import { randomBytes,randomUUID } from 'node:crypto';
import sharp from 'sharp';

export async function testProducts({request,check,database,boot,main,warehouse,unit}) {
  const suffix=randomBytes(4).toString('hex');
  const create=async(label,extra={})=>(await request('/api/products',{sku:`LIFE-${label}-${suffix}`,name:`Lifecycle ${label}`,inventoryUnitId:unit.id,salesUnitId:unit.id,branchId:main.id,price:20,cost:5,taxRate:0,...extra},201)).data;
  const preview=async product=>(await request(`/api/products/${product.id}/lifecycle`)).data;
  const change=(product,body,expected=200,session)=>request(`/api/products/${product.id}/lifecycle`,body,expected,'POST',session);
  const removeBody=(outcome='DELETED')=>({action:'delete',expectedOutcome:outcome,requestKey:randomUUID()});
  const receive=(product,quantity=10)=>request('/api/inventory/movements',{productId:product.id,warehouseId:warehouse.id,unitId:unit.id,quantity,unitCost:5,movementType:'RECEIPT'},201);
  await check('bundle offers show contents, atomically issue component stock, and restock the same contents on return',async()=>{
    const serial=`BND-${suffix}`;
    const phone=await create('bundle-phone',{price:6000,cost:4500,weighted:false,trackBatches:false,deviceDetails:{type:'PHONE',condition:'NEW',serial}});
    const caseProduct=await create('bundle-case',{price:500,cost:300,weighted:false,trackBatches:false});
    await receive(phone,1);await receive(caseProduct,4);
    const offer=await create('bundle-offer',{bundleEnabled:true,bundleItems:[{productId:phone.id,quantity:1},{productId:caseProduct.id,quantity:1}],price:6500,cost:4800,trackInventory:false,weighted:false,trackBatches:false});
    const listed=(await request(`/api/products?branchId=${main.id}`)).data.products.find(row=>row.id===offer.id);
    assert.equal(listed.bundleEnabled,true);assert.equal(Number(listed.stock),1);assert.equal(listed.bundleItems.length,2);
    const legacyDetails=(await database.query('SELECT sku,name FROM products WHERE id=$1',[caseProduct.id])).rows[0];
    const legacyConversion=await request('/api/products',{id:caseProduct.id,sku:legacyDetails.sku,name:legacyDetails.name,inventoryUnitId:unit.id,salesUnitId:unit.id,branchId:main.id,price:500,cost:300,bundleEnabled:true,bundleItems:[{productId:phone.id,quantity:1}]},400,'PATCH');
    assert.match(legacyConversion.data.error,/Create a new product SKU/);
    const fractionalSale=await request('/api/sales',{branchId:main.id,warehouseId:warehouse.id,channel:'POS',items:[{productId:offer.id,unitId:unit.id,quantity:0.5,deviceScan:serial}],payments:[{method:'CARD',amount:3250}],expectedTotal:3250},400);
    assert.match(fractionalSale.data.error,/whole number/);
    const wrongScan=await request('/api/sales',{branchId:main.id,warehouseId:warehouse.id,channel:'POS',items:[{productId:offer.id,unitId:unit.id,quantity:1,deviceScan:'WRONG'}],payments:[{method:'CARD',amount:6500}],expectedTotal:6500},400);
    assert.match(wrongScan.data.error,/Scan the serial number or IMEI/);
    const sale=(await request('/api/sales',{branchId:main.id,warehouseId:warehouse.id,channel:'POS',requestKey:randomUUID(),items:[{productId:offer.id,unitId:unit.id,quantity:1,deviceScan:serial}],payments:[{method:'CARD',amount:6500}],expectedTotal:6500},201)).data;
    assert.equal(Number(sale.total),6500);
    const saleItem=(await database.query('SELECT id,recipe_snapshot,bundle_snapshot FROM sale_items WHERE sale_id=$1',[sale.id])).rows[0];
    assert.equal(saleItem.bundle_snapshot,true);assert.equal(saleItem.recipe_snapshot.length,2);
    const afterSale=(await database.query('SELECT product_id,quantity FROM inventory_balances WHERE warehouse_id=$1 AND product_id=ANY($2::uuid[]) ORDER BY product_id',[warehouse.id,[phone.id,caseProduct.id]])).rows;
    assert.deepEqual(afterSale.map(row=>Number(row.quantity)).sort((a,b)=>a-b),[0,3]);
    const receipt=(await request(`/api/sales/${sale.id}`)).data;assert.equal(receipt.items[0].bundleComponents.length,2);
    await request('/api/returns',{saleId:sale.id,refundMethod:'CARD',requestKey:randomUUID(),deviceScans:{[saleItem.id]:serial},items:[{saleItemId:saleItem.id,quantity:1,condition:'RESELLABLE'}]},201);
    const afterReturn=(await database.query('SELECT product_id,quantity FROM inventory_balances WHERE product_id=ANY($1::uuid[]) ORDER BY product_id',[ [phone.id,caseProduct.id] ])).rows;
    assert.deepEqual(afterReturn.map(row=>Number(row.quantity)).sort((a,b)=>a-b),[1,4]);
  });
  await check('product photos and flexible specifications persist safely and can be removed',async()=>{
    const png=await sharp({create:{width:1,height:1,channels:3,background:{r:15,g:75,b:96}}}).png().toBuffer();
    const deviceDetails={type:'PHONE',condition:'USED',brand:'Pixel',model:'8',color:'Blue',storageGb:256,ramGb:8,attributes:[{name:'Screen size',value:'6.2 inch'},{name:'Network',value:'5G'}]};
    const product=await create('photo',{imageDataUrl:`data:image/png;base64,${png.toString('base64')}`,deviceDetails});
    const stored=(await database.query('SELECT image_content_type,octet_length(image_data) AS size,device_details->\'attributes\' AS attributes FROM products WHERE id=$1',[product.id])).rows[0];
    assert.equal(stored.image_content_type,'image/webp');assert.ok(Number(stored.size)>0);assert.deepEqual(stored.attributes,deviceDetails.attributes);
    const list=(await request(`/api/products?branchId=${main.id}`)).data.products.find(row=>row.id===product.id);assert.equal(list.hasImage,true);
    const photo=await request(`/api/products/${product.id}/image`);assert.equal(photo.response.headers.get('content-type'),'image/webp');assert.match(photo.response.headers.get('cache-control')||'',/no-store/);
    const etag=photo.response.headers.get('etag');assert.ok(etag);
    const conditional=await request(`/api/products/${product.id}/image`,undefined,304,'GET',undefined,{'If-None-Match':etag});
    assert.match(conditional.response.headers.get('cache-control')||'',/no-store/);
    await request(`/api/products/${product.id}/image`,undefined,401,'GET','');
    await request(`/api/products/${product.id}/image`,undefined,401,'GET','',{'If-None-Match':etag});
    await request('/api/products',{id:product.id,sku:`LIFE-PHOTO-${suffix}`,name:'Lifecycle photo',inventoryUnitId:unit.id,salesUnitId:unit.id,branchId:main.id,price:20,cost:5,imageDataUrl:null},200,'PATCH');
    assert.equal((await database.query('SELECT image_data FROM products WHERE id=$1',[product.id])).rows[0].image_data,null);
    await request(`/api/products/${product.id}/image`,undefined,404);
  });
  await check('unused product deletion removes catalogue metadata and zero balances exactly once and audits its identity',async()=>{
    const product=await create('unused',{barcode:`BAR-${suffix}`});
    const variant=(await database.query('INSERT INTO product_variants(product_id,sku) VALUES($1,$2) RETURNING id',[product.id,`VAR-${suffix}`])).rows[0];
    await database.query('INSERT INTO inventory_balances(warehouse_id,product_id) VALUES($1,$2)',[warehouse.id,product.id]);
    const inspected=await preview(product);assert.equal(inspected.outcome,'DELETED');assert.deepEqual(inspected.reasons,[]);
    const body=removeBody();const results=await Promise.all([change(product,body),change(product,body)]);
    assert.equal(results[0].data.outcome,'DELETED');assert.deepEqual(results[1].data,results[0].data);
    assert.equal((await database.query('SELECT 1 FROM products WHERE id=$1',[product.id])).rowCount,0);
    assert.equal((await database.query('SELECT 1 FROM product_variants WHERE id=$1',[variant.id])).rowCount,0);
    for(const table of ['product_prices','product_barcodes','product_unit_conversions','inventory_balances'])assert.equal((await database.query(`SELECT 1 FROM ${table} WHERE product_id=$1`,[product.id])).rowCount,0);
    const audit=(await database.query("SELECT before_data FROM audit_logs WHERE action='PRODUCT_DELETED' AND entity_id=$1",[product.id])).rows;
    assert.equal(audit.length,1);assert.equal(audit[0].before_data.sku,`LIFE-unused-${suffix}`.toUpperCase());
    await change(product,{...body,action:'restore',expectedOutcome:'RESTORED'},409);
  });
  const used=await create('used');await receive(used);
  await check('delete archives a used product while preserving stock and hiding it from checkout',async()=>{
    const inspected=await preview(used);assert.equal(inspected.outcome,'ARCHIVED');assert.ok(inspected.reasons.includes('stock'));assert.ok(inspected.reasons.includes('movements'));
    const body=removeBody('ARCHIVED');await change(used,body);await change(used,body);
    assert.ok((await database.query('SELECT archived_at FROM products WHERE id=$1',[used.id])).rows[0].archived_at);
    assert.equal(Number((await database.query('SELECT quantity FROM inventory_balances WHERE product_id=$1',[used.id])).rows[0].quantity),10);
    assert.ok(!(await request('/api/bootstrap')).data.products.some(row=>row.id===used.id));
    assert.equal((await database.query("SELECT 1 FROM audit_logs WHERE action='PRODUCT_ARCHIVED' AND entity_id=$1",[used.id])).rowCount,1);
    await change(used,removeBody('ARCHIVED'),400);
  });
  await check('archive restoration retries preserve the product identity, prices, stock and barcode',async()=>{
    const before=(await database.query('SELECT id,price,cost FROM product_prices WHERE product_id=$1 ORDER BY id',[used.id])).rows;
    const body={action:'restore',expectedOutcome:'RESTORED',requestKey:randomUUID()};
    await Promise.all([change(used,body),change(used,body)]);
    assert.equal((await database.query('SELECT archived_at FROM products WHERE id=$1',[used.id])).rows[0].archived_at,null);
    assert.ok((await request('/api/bootstrap')).data.products.some(row=>row.id===used.id));
    assert.deepEqual((await database.query('SELECT id,price,cost FROM product_prices WHERE product_id=$1 ORDER BY id',[used.id])).rows,before);
    assert.equal((await database.query("SELECT 1 FROM audit_logs WHERE action='PRODUCT_RESTORED' AND entity_id=$1",[used.id])).rowCount,1);
    await change(used,{...body,requestKey:randomUUID()},400);
  });
  await check('historical movements prevent permanent deletion even after the stock reaches zero',async()=>{
    await request('/api/inventory/movements',{productId:used.id,warehouseId:warehouse.id,unitId:unit.id,quantity:10,movementType:'ISSUE'},201);
    const inspected=await preview(used);assert.equal(inspected.outcome,'ARCHIVED');assert.ok(inspected.reasons.includes('movements'));assert.ok(!inspected.reasons.includes('stock'));
  });
  await check('stale deletion previews cannot remove stock recorded before the product lock is acquired',async()=>{
    const product=await create('race');assert.equal((await preview(product)).outcome,'DELETED');
    const client=await database.connect();let pending;
    try{
      await client.query('BEGIN');await client.query('SELECT id FROM products WHERE id=$1 FOR KEY SHARE',[product.id]);
      pending=change(product,removeBody(),400);
      await client.query('INSERT INTO inventory_balances(warehouse_id,product_id,quantity) VALUES($1,$2,7)',[warehouse.id,product.id]);
      await client.query('COMMIT');await pending;
    }catch(error){await client.query('ROLLBACK');if(pending)await pending.catch(()=>{});throw error;}finally{client.release();}
    assert.equal((await preview(product)).outcome,'ARCHIVED');
    assert.equal(Number((await database.query('SELECT quantity FROM inventory_balances WHERE product_id=$1',[product.id])).rows[0].quantity),7);
    assert.equal((await database.query('SELECT archived_at FROM products WHERE id=$1',[product.id])).rows[0].archived_at,null);
  });
  await check('recipe configuration and ingredient snapshots prevent destructive cascading deletion',async()=>{
    const ingredient=await create('ingredient'),dish=await create('dish',{trackInventory:false});
    const recipe=(await database.query('INSERT INTO recipes(product_id,yield_quantity,yield_unit_id) VALUES($1,1,$2) RETURNING id',[dish.id,unit.id])).rows[0];
    await database.query('INSERT INTO recipe_items(recipe_id,ingredient_product_id,unit_id,quantity) VALUES($1,$2,$3,1)',[recipe.id,ingredient.id,unit.id]);
    assert.ok((await preview(dish)).reasons.includes('recipes'));
    const order=(await request('/api/restaurant/orders',{branchId:main.id,warehouseId:warehouse.id,orderType:'TAKEAWAY',items:[{productId:dish.id,quantity:1}]},201)).data;
    await database.query('DELETE FROM recipe_items WHERE recipe_id=$1',[recipe.id]);await database.query('DELETE FROM recipes WHERE id=$1',[recipe.id]);
    const inspected=await preview(ingredient);assert.equal(inspected.outcome,'ARCHIVED');assert.ok(inspected.reasons.includes('restaurant'));assert.ok(!inspected.reasons.includes('recipes'));
    await change(ingredient,removeBody('ARCHIVED'));
    assert.ok((await database.query('SELECT recipe_snapshot FROM restaurant_order_items WHERE restaurant_order_id=$1',[order.id])).rows[0].recipe_snapshot.some(item=>item.productId===ingredient.id));
  });
  await check('product lifecycle APIs enforce permissions and reject malformed commands',async()=>{
    const username=`life_viewer_${suffix}`,password=randomBytes(20).toString('hex');
    await request('/api/users',{username,password,displayName:'Lifecycle viewer',branchId:main.id,permissions:['products.view']},201);
    const cookie=(await request('/api/auth/login',{username,password})).response.headers.get('set-cookie').split(';')[0];
    await request(`/api/products/${used.id}/lifecycle`,undefined,403,'GET',cookie);
    await change(used,removeBody('ARCHIVED'),403,cookie);
    for(const body of [null,[],{action:'wipe',expectedOutcome:'DELETED',requestKey:randomUUID()},{action:'delete',expectedOutcome:'DELETED'}, {action:'restore',expectedOutcome:'DELETED',requestKey:randomUUID()}])await change(used,body,400);
    await request('/api/products/bad/lifecycle',undefined,400);
  });
}
