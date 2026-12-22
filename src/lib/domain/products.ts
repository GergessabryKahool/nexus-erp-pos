import { query, transaction } from '@/lib/server/db';
import { assertActorBranch, type Actor } from '@/lib/server/auth';
import { ConflictError, requiredString, requiredUuid } from '@/lib/server/http';
import { nonNegativeNumber } from '@/lib/domain/validation';
import { convertQuantity } from '@/lib/domain/units';
import { enableBatchTracking } from '@/lib/domain/batches';
import { deviceDetails, deviceIdentifiers } from '@/lib/domain/device-details';
import { parseBundleComponents } from '@/lib/domain/bundles';
import { normalizeImageDataUrl } from '@/lib/server/images';

export async function saveProduct(body: Record<string, unknown>, actor: Actor, editing = false) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('VALIDATION:Invalid product input.');
  const sku = requiredString(body.sku, 'SKU').toUpperCase();
  const name = requiredString(body.name, 'Product name');
  const inventoryUnitId = requiredUuid(body.inventoryUnitId, 'Inventory unit');
  const salesUnitId = requiredUuid(body.salesUnitId || inventoryUnitId, 'Sales unit');
  const price = nonNegativeNumber(body.price, 'Price');
  const cost = nonNegativeNumber(body.cost, 'Cost', 0);
  const settings = (await query("SELECT value FROM settings WHERE key='application' AND branch_id IS NULL")).rows[0]?.value;
  const taxRate = nonNegativeNumber(body.taxRate, 'Tax rate', Number(settings?.tax || 0));
  const minStock = nonNegativeNumber(body.minStock, 'Minimum stock', 0);
  const reorderLevel = nonNegativeNumber(body.reorderLevel, 'Reorder level', 0);
  if (taxRate > 100) throw new Error('VALIDATION:Tax rate cannot exceed 100%.');
  const branchId = body.branchId ? requiredUuid(body.branchId, 'Branch') : actor.branchId;
  if (branchId) assertActorBranch(actor, branchId);
  const imageChanged = Object.hasOwn(body, 'imageDataUrl');
  const imageInput = body.imageDataUrl;
  const image = !imageChanged || imageInput === null || imageInput === '' ? null : await normalizeImageDataUrl(imageInput);
  return transaction(async client => {
    const old = editing ? (await client.query('SELECT *,EXTRACT(EPOCH FROM updated_at)::text AS "editVersion" FROM products WHERE id=$1 FOR UPDATE', [requiredUuid(body.id, 'Product')])).rows[0] : null;
    if (editing && !old) throw new Error('VALIDATION:Product was not found.');
    // Catalog drafts retain the full PostgreSQL timestamp precision. Compare
    // under the row lock so two writers cannot both accept the same version.
    if (old && body.editVersion !== undefined && body.editVersion !== old.editVersion) {
      throw new ConflictError('This product changed during editing.');
    }
    const device = deviceDetails(body.deviceDetails ?? old?.device_details ?? {});
    const identifiers = deviceIdentifiers(device);
    const oldBundle = old ? Boolean((await client.query("SELECT 1 FROM recipes WHERE product_id=$1 AND active AND kind='BUNDLE'",[old.id])).rowCount) : false;
    const bundleEnabled = body.bundleEnabled === undefined ? oldBundle : body.bundleEnabled;
    if (typeof bundleEnabled !== 'boolean') throw new Error('VALIDATION:Invalid bundleEnabled.');
    if (bundleEnabled && old && !oldBundle) throw new Error('VALIDATION:Create a new product SKU for a bundle so existing stock and sales history stay intact.');
    if (bundleEnabled && identifiers.length) throw new Error('VALIDATION:A bundle parent cannot have its own serial or IMEI; put the identified device in the bundle contents.');
    if(old && JSON.stringify(deviceIdentifiers(old.device_details))!==JSON.stringify(identifiers)) {
      const history=await client.query('SELECT 1 FROM inventory_movements WHERE product_id=$1 UNION ALL SELECT 1 FROM online_order_items WHERE product_id=$1 UNION ALL SELECT 1 FROM device_inspections WHERE product_id=$1 UNION ALL SELECT 1 FROM device_external_reviews WHERE product_id=$1 LIMIT 1',[old.id]);
      if(history.rowCount)throw new Error('VALIDATION:Device identifiers cannot change after stock or order history.');
    }
    if (old && (old.inventory_unit_id !== inventoryUnitId || old.sales_unit_id !== salesUnitId)) throw new Error('VALIDATION:Existing product units cannot be changed; create a new product to preserve historical quantities.');
    const purchaseUnitId = requiredUuid(body.purchaseUnitId ?? old?.purchase_unit_id ?? inventoryUnitId, 'Purchase unit');
    const unitRows = (await client.query('SELECT id,dimension FROM units WHERE id=ANY($1::uuid[]) AND active', [[inventoryUnitId,salesUnitId,purchaseUnitId]])).rows;
    if (unitRows.length !== new Set([inventoryUnitId,salesUnitId,purchaseUnitId]).size) throw new Error('VALIDATION:Choose active units.');
    const text = (key: string, column: string, max = 200) => {
      const value = body[key] ?? old?.[column] ?? '';
      if (typeof value !== 'string' || value.length > max) throw new Error(`VALIDATION:Invalid ${key}.`);
      return value.trim();
    };
    const boolean = (key: string, column: string, fallback: boolean) => {
      const value = body[key] ?? old?.[column] ?? fallback;
      if (typeof value !== 'boolean') throw new Error(`VALIDATION:Invalid ${key}.`);
      return value;
    };
    const optionalNumber = (key: string, column: string, min: number, max: number, integer = false) => {
      const value = body[key] === undefined ? old?.[column] : body[key];
      if (value === '' || value === null || value === undefined) return null;
      if ((typeof value !== 'number' && typeof value !== 'string') || !Number.isFinite(Number(value)) || Number(value) < min || Number(value) > max || (integer && !Number.isInteger(Number(value)))) throw new Error(`VALIDATION:Invalid ${key}.`);
      return Number(value);
    };
    const categoryId = body.categoryId === undefined ? old?.category_id || null : body.categoryId ? requiredUuid(body.categoryId, 'Category') : null;
    const supplierId = body.preferredSupplierId === undefined ? old?.preferred_supplier_id || null : body.preferredSupplierId ? requiredUuid(body.preferredSupplierId, 'Supplier') : null;
    if (categoryId && !(await client.query('SELECT 1 FROM product_categories WHERE id=$1 AND active', [categoryId])).rowCount) throw new Error('VALIDATION:Choose an active category.');
    if (supplierId && !(await client.query('SELECT 1 FROM suppliers WHERE id=$1 AND active', [supplierId])).rowCount) throw new Error('VALIDATION:Choose an active supplier.');
    const trackInventory = bundleEnabled ? false : boolean('trackInventory','track_inventory',true);
    const trackBatches = bundleEnabled ? false : boolean('trackBatches','track_batches',false);
    const weighted = bundleEnabled ? false : boolean('weighted','weighted',false);
    if(old&&(await client.query(`SELECT 1 WHERE EXISTS(SELECT 1 FROM recipe_items ri JOIN recipes r ON r.id=ri.recipe_id WHERE ri.ingredient_product_id=$1 AND r.active AND r.kind='BUNDLE')
        OR EXISTS(SELECT 1 FROM sale_items si WHERE si.bundle_snapshot AND si.recipe_snapshot @> jsonb_build_array(jsonb_build_object('productId',$1::text)))`,[old.id])).rowCount&&(!trackInventory||trackBatches)){
      throw new Error('VALIDATION:This product is used in an active or historical bundle and must remain stock-tracked without batch tracking. Remove it from active offers before changing these settings.');
    }
    if (old && identifiers.length) {
      const invalidBundleComponent = await client.query(
        `SELECT 1 FROM recipe_items ri
         JOIN recipes r ON r.id = ri.recipe_id
         WHERE ri.ingredient_product_id = $1 AND r.active AND r.kind = 'BUNDLE'
           AND (
             ri.quantity <> 1
             OR EXISTS (
               SELECT 1 FROM recipe_items sibling
               JOIN products sp ON sp.id = sibling.ingredient_product_id
               WHERE sibling.recipe_id = r.id
                 AND sibling.ingredient_product_id <> $1
                 AND (
                   COALESCE(sp.device_details->>'serial', '') <> ''
                   OR COALESCE(sp.device_details->>'imei1', '') <> ''
                   OR COALESCE(sp.device_details->>'imei2', '') <> ''
                 )
             )
           )
         LIMIT 1`,
        [old.id],
      );
      if (invalidBundleComponent.rowCount) {
        throw new Error('VALIDATION:An identified phone/device can appear once per bundle, and a bundle can contain only one identified device.');
      }
    }
    if (bundleEnabled && (inventoryUnitId !== salesUnitId || unitRows.find(unit => unit.id === inventoryUnitId)?.dimension !== 'COUNT')) {
      throw new Error('VALIDATION:Bundle products must use one count unit for inventory and sales.');
    }
    if(identifiers.length && (!trackInventory || weighted || trackBatches || inventoryUnitId!==salesUnitId || inventoryUnitId!==purchaseUnitId || unitRows.find(unit=>unit.id===inventoryUnitId)?.dimension!=='COUNT'))throw new Error('VALIDATION:An identified device requires one count unit for buying, selling and stock, inventory tracking, and no weight or lots.');
    if (trackBatches && !trackInventory) throw new Error('VALIDATION:Batch tracking requires inventory tracking.');
    if (weighted && [inventoryUnitId,salesUnitId].some(id => unitRows.find(unit => unit.id === id)?.dimension !== 'WEIGHT')) throw new Error('VALIDATION:Variable-weight products require weight units for stock and sales.');
    const storageCondition = text('storageCondition','storage_condition') || 'CHILLED';
    if (!['FRESH','CHILLED','FROZEN','AMBIENT'].includes(storageCondition)) throw new Error('VALIDATION:Invalid storage condition.');
    const tempMin = optionalNumber('storageTempMin','storage_temp_min',-100,100);
    const tempMax = optionalNumber('storageTempMax','storage_temp_max',-100,100);
    if (tempMin !== null && tempMax !== null && tempMin > tempMax) throw new Error('VALIDATION:Minimum storage temperature cannot exceed maximum.');
    const shelfLifeDays = optionalNumber('shelfLifeDays','shelf_life_days',1,3650,true);
    const expiryAlertDays = optionalNumber('expiryAlertDays','expiry_alert_days',0,365,true) ?? 7;
    const conversions = new Map<string, number>();
    for (const [unitId,key] of [[salesUnitId,'salesFactor'],[purchaseUnitId,'purchaseFactor']]) {
      const supplied = body[key];
      const factor = unitId === inventoryUnitId ? 1 : supplied === undefined || supplied === '' || supplied === null
        ? await convertQuantity(client,1,unitId,inventoryUnitId,old?.id) : nonNegativeNumber(supplied,key);
      if (factor <= 0 || factor > 1e9) throw new Error('VALIDATION:Conversion factor must be greater than zero.');
      if (conversions.has(unitId) && Math.abs(conversions.get(unitId)! - factor) > 1e-9) throw new Error('VALIDATION:One unit cannot have different purchase and sales weights.');
      if (unitId !== inventoryUnitId && unitRows.find(unit => unit.id === unitId)?.dimension === 'WEIGHT' && unitRows.find(unit => unit.id === inventoryUnitId)?.dimension === 'WEIGHT') {
        const standard = await convertQuantity(client,1,unitId,inventoryUnitId);
        if (Math.abs(standard-factor) > Math.max(1e-8, standard*1e-8)) throw new Error('VALIDATION:Weight units must use their standard conversion.');
      }
      conversions.set(unitId,factor);
    }
    if (old) {
      const hasHistory = Boolean((await client.query('SELECT 1 FROM inventory_movements WHERE product_id=$1 LIMIT 1', [old.id])).rowCount);
      if (hasHistory && old.track_inventory !== trackInventory) throw new Error('VALIDATION:Inventory tracking cannot change after stock movements.');
      if (old.track_batches && !trackBatches) throw new Error('VALIDATION:Batch tracking cannot be disabled after activation.');
      const oldFactors = (await client.query('SELECT unit_id FROM product_unit_conversions WHERE product_id=$1', [old.id])).rows;
      if (hasHistory) for (const [unitId,factor] of conversions) {
        if (![old.inventory_unit_id,old.sales_unit_id,old.purchase_unit_id,...oldFactors.map(row=>row.unit_id)].includes(unitId)) continue;
        const previous = await convertQuantity(client,1,unitId,inventoryUnitId,old.id);
        if (Math.abs(previous-factor) > Math.max(1e-8,previous*1e-8)) throw new Error('VALIDATION:Unit weights cannot change after stock movements; create a new product.');
      }
    }
    const fields = {
      device_details:JSON.stringify(device),
      sku,name,inventory_unit_id:inventoryUnitId,sales_unit_id:salesUnitId,purchase_unit_id:purchaseUnitId,
      tax_rate:taxRate,min_stock:minStock,reorder_level:reorderLevel,category_id:categoryId,
      description:text('description','description',2000),weighted,track_inventory:trackInventory,
      meat_type:text('meatType','meat_type'),cut_name:text('cutName','cut_name'),origin_country:text('originCountry','origin_country'),
      storage_condition:storageCondition,storage_temp_min:tempMin,storage_temp_max:tempMax,
      shelf_life_days:shelfLifeDays,expiry_alert_days:expiryAlertDays,preferred_supplier_id:supplierId,updated_by:actor.id,
    };
    const columns = Object.keys(fields), values = Object.values(fields);
    let id = old?.id as string | undefined;
    if (id) {
      await client.query(`UPDATE products SET ${columns.map((column,i) => `${column}=$${i+2}`).join(',')},updated_at=GREATEST(now(),updated_at+interval '1 microsecond') WHERE id=$1`, [id,...values]);
      await client.query('UPDATE product_prices SET effective_to=now() WHERE product_id=$1 AND unit_id=$2 AND branch_id IS NOT DISTINCT FROM $3::uuid AND effective_to IS NULL', [id,salesUnitId,branchId]);
    } else {
      id = (await client.query<{id:string}>(`INSERT INTO products (${columns.join(',')},created_by) VALUES (${values.map((_,i)=>`$${i+1}`).join(',')},$${values.length+1}) RETURNING id`, [...values,actor.id])).rows[0].id;
    }
    if (imageChanged) await client.query(
      'UPDATE products SET image_data=$2,image_content_type=$3,image_updated_at=CASE WHEN $2::bytea IS NULL THEN NULL ELSE now() END WHERE id=$1',
      [id,image?.data??null,image?.contentType??null]
    );
    for (const [unitId,factor] of conversions) if (unitId !== inventoryUnitId) await client.query('INSERT INTO product_unit_conversions(product_id,unit_id,factor) VALUES($1,$2,$3) ON CONFLICT(product_id,unit_id) DO UPDATE SET factor=EXCLUDED.factor', [id,unitId,factor]);
    await client.query('DELETE FROM product_device_identifiers WHERE product_id=$1',[id]);
    for(const [kind,value] of identifiers)await client.query('INSERT INTO product_device_identifiers(product_id,kind,value) VALUES($1,$2,$3)',[id,kind,value]);
    if (trackBatches && !old?.track_batches) {
      if (actor.branchId && !actor.permissions.includes('system.admin')) {
        throw new Error('VALIDATION:Global product batch configuration requires a global administrator.');
      }
      await enableBatchTracking(client, id);
    }
    if ('barcode' in body) {
      const barcode = text('barcode','unused',120);
      if (barcode) {
        const existing = (await client.query('SELECT id,product_id FROM product_barcodes WHERE code=$1', [barcode])).rows[0];
        if (existing && existing.product_id !== id) throw new Error('VALIDATION:This barcode belongs to another product.');
        await client.query('UPDATE product_barcodes SET primary_barcode=false WHERE product_id=$1 AND primary_barcode', [id]);
        if (existing) await client.query('UPDATE product_barcodes SET primary_barcode=true,unit_id=$2 WHERE id=$1', [existing.id,salesUnitId]);
        else await client.query("INSERT INTO product_barcodes(product_id,unit_id,code,symbology,primary_barcode) VALUES($1,$2,$3,'CODE128',true)", [id,salesUnitId,barcode]);
      } else await client.query('DELETE FROM product_barcodes WHERE product_id=$1 AND primary_barcode', [id]);
    }
    await client.query('INSERT INTO product_prices(product_id,unit_id,price,cost,branch_id) VALUES($1,$2,$3,$4,$5)', [id,salesUnitId,price,cost,branchId]);
    const existingRecipe = (await client.query('SELECT id,kind,active FROM recipes WHERE product_id=$1 FOR UPDATE',[id])).rows[0];
    if (bundleEnabled) {
      const rawItems = body.bundleItems===undefined&&existingRecipe?.kind==='BUNDLE'
        ? (await client.query('SELECT ingredient_product_id AS "productId",quantity FROM recipe_items WHERE recipe_id=$1 ORDER BY ingredient_product_id',[existingRecipe.id])).rows
        : body.bundleItems;
      const normalized=parseBundleComponents(rawItems,id);
      if (existingRecipe && existingRecipe.kind !== 'BUNDLE' && existingRecipe.active) throw new Error('VALIDATION:This product already has an active prepared recipe; create a separate bundle product.');
      const componentRows = (await client.query(`SELECT p.id,p.track_inventory,p.track_batches,p.archived_at,p.device_details,
          r.active AS nested_recipe,EXISTS(SELECT 1 FROM product_variants pv WHERE pv.product_id=p.id AND pv.active) AS has_variants
        FROM products p LEFT JOIN recipes r ON r.product_id=p.id
        WHERE p.id=ANY($1::uuid[]) FOR SHARE OF p`,[normalized.map(item=>item.productId)])).rows;
      if (componentRows.length !== normalized.length || componentRows.some(row=>row.archived_at || !row.track_inventory || row.track_batches || row.has_variants || row.nested_recipe)) {
        throw new Error('VALIDATION:Bundle components must be active stock products without variants, batch tracking, or active recipes.');
      }
      const serialized = componentRows.filter(row=>deviceIdentifiers(row.device_details).length);
      if (serialized.length > 1 || (serialized.length === 1 && normalized.find(item=>item.productId===serialized[0].id)?.quantity !== 1)) {
        throw new Error('VALIDATION:An identified phone/device can appear once per bundle, and a bundle can contain only one identified device.');
      }
      const recipe = existingRecipe
        ? (await client.query("UPDATE recipes SET yield_quantity=1,yield_unit_id=$2,active=true,kind='BUNDLE',updated_at=now() WHERE id=$1 RETURNING id",[existingRecipe.id,salesUnitId])).rows[0]
        : (await client.query("INSERT INTO recipes(product_id,yield_quantity,yield_unit_id,active,kind) VALUES($1,1,$2,true,'BUNDLE') RETURNING id",[id,salesUnitId])).rows[0];
      await client.query('DELETE FROM recipe_items WHERE recipe_id=$1',[recipe.id]);
      for (const item of normalized) {
        await client.query('INSERT INTO recipe_items(recipe_id,ingredient_product_id,unit_id,quantity) SELECT $1,$2,p.inventory_unit_id,$3 FROM products p WHERE p.id=$2',[recipe.id,item.productId,item.quantity]);
      }
    } else if (existingRecipe?.kind === 'BUNDLE' && existingRecipe.active) {
      await client.query('UPDATE recipes SET active=false,updated_at=now() WHERE id=$1',[existingRecipe.id]);
    }
    await client.query("INSERT INTO audit_logs(user_id,action,entity_type,entity_id,after_data) VALUES($1,$2,'product',$3,$4)", [actor.id,editing?'PRODUCT_UPDATED':'PRODUCT_CREATED',id,JSON.stringify({sku,name,price,branchId,trackBatches,bundleEnabled,hasImage:imageChanged?Boolean(image):Boolean(old?.image_data)})]);
    return {id,bundleEnabled};
  });
}
