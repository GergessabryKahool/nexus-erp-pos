import { readJsonObject } from '@/lib/server/http';
﻿import { NextResponse } from 'next/server';
import { query, transaction } from '@/lib/server/db';
import { assertActorBranch, requirePermission } from '@/lib/server/auth';
import { assertSameOrigin, jsonError, requiredString, requiredUuid } from '@/lib/server/http';
import { saveProduct } from '@/lib/domain/products';
import { optionalUuid } from '@/lib/domain/request-validation';

export async function GET(request: Request) {
  try {
    const actor = await requirePermission('products.view');
    const params = new URL(request.url).searchParams;
    const search = (params.get('q')?.trim() ?? '').slice(0, 120);
    const requestedBranchId = optionalUuid(params.get('branchId'), 'Branch');
    const branchId = requestedBranchId || actor.branchId;
    if (branchId) assertActorBranch(actor, branchId);
    const result = await query(`SELECT p.id, p.sku, p.name, EXTRACT(EPOCH FROM p.updated_at)::text AS "editVersion", p.inventory_unit_id AS "inventoryUnitId", p.sales_unit_id AS "salesUnitId", p.tax_rate AS "taxRate",
      p.min_stock AS "minStock", p.reorder_level AS "reorderLevel", p.archived_at AS "archivedAt", p.image_data IS NOT NULL AS "hasImage", pp.price, pp.cost,
      p.category_id AS "categoryId", p.track_inventory AS "trackInventory",
      p.purchase_unit_id AS "purchaseUnitId",p.description,p.weighted,p.track_batches AS "trackBatches",p.device_details AS "deviceDetails",
      p.meat_type AS "meatType",p.cut_name AS "cutName",p.origin_country AS "originCountry",
      p.storage_condition AS "storageCondition",p.storage_temp_min AS "storageTempMin",p.storage_temp_max AS "storageTempMax",
      p.shelf_life_days AS "shelfLifeDays",p.expiry_alert_days AS "expiryAlertDays",p.preferred_supplier_id AS "preferredSupplierId",
      COALESCE(bundle.enabled,false) AS "bundleEnabled",COALESCE(bundle.items,'[]'::jsonb) AS "bundleItems",
      EXISTS(SELECT 1 FROM product_variants pv WHERE pv.product_id=p.id AND pv.active) AS "hasVariants",
      EXISTS(SELECT 1 FROM recipes active_recipe WHERE active_recipe.product_id=p.id AND active_recipe.active) AS "hasActiveRecipe",
      CASE WHEN bundle.enabled THEN COALESCE(bundle.stock,0) ELSE COALESCE(stock.quantity,0) END AS stock,
      (SELECT code FROM product_barcodes WHERE product_id=p.id AND primary_barcode LIMIT 1) AS barcode,
      (SELECT factor FROM product_unit_conversions WHERE product_id=p.id AND unit_id=p.sales_unit_id) AS "salesFactor",
      (SELECT factor FROM product_unit_conversions WHERE product_id=p.id AND unit_id=p.purchase_unit_id) AS "purchaseFactor",
      COALESCE(expiry.expired,0) AS "expiredQuantity",COALESCE(expiry.soon,0) AS "expiringQuantity",expiry.next_date AS "nextExpiry"
      FROM (
        SELECT p.* FROM products p
        WHERE $1 = '' OR strpos(lower(concat_ws(' ',p.name,p.sku,p.cut_name,p.meat_type,p.device_details::text)),lower($1)) > 0
          OR EXISTS (SELECT 1 FROM product_barcodes b WHERE b.product_id=p.id AND b.primary_barcode AND strpos(lower(b.code),lower($1)) > 0)
        ORDER BY p.archived_at NULLS FIRST,p.name,p.id LIMIT 500
      ) p LEFT JOIN LATERAL (SELECT price, cost FROM product_prices WHERE product_id = p.id AND unit_id = p.sales_unit_id
        AND (branch_id = $2 OR branch_id IS NULL) AND effective_from <= now() AND (effective_to IS NULL OR effective_to > now())
        ORDER BY (branch_id IS NOT NULL) DESC, effective_from DESC LIMIT 1) pp ON true
      LEFT JOIN LATERAL (SELECT SUM(ib.quantity - ib.reserved_quantity) AS quantity FROM inventory_balances ib JOIN warehouses w ON w.id = ib.warehouse_id
        WHERE ib.product_id = p.id AND ($2::uuid IS NULL OR w.branch_id = $2)) stock ON true
      LEFT JOIN LATERAL (
        SELECT true AS enabled,GREATEST(0,MIN(FLOOR(COALESCE(component_stock.quantity,0)/ri.quantity))) AS stock,
          jsonb_agg(jsonb_build_object('productId',cp.id,'name',cp.name,'sku',cp.sku,'quantity',ri.quantity,
            'inventoryUnitId',cp.inventory_unit_id,'unitName',cu.name,'stock',COALESCE(component_stock.quantity,0),
            'requiresDeviceScan',(COALESCE(cp.device_details->>'serial','')<>'' OR COALESCE(cp.device_details->>'imei1','')<>'' OR COALESCE(cp.device_details->>'imei2','')<>''))
            ORDER BY cp.name) AS items
        FROM recipes r JOIN recipe_items ri ON ri.recipe_id=r.id
        JOIN products cp ON cp.id=ri.ingredient_product_id JOIN units cu ON cu.id=cp.inventory_unit_id
        LEFT JOIN LATERAL (SELECT SUM(ib.quantity-ib.reserved_quantity) AS quantity FROM inventory_balances ib JOIN warehouses cw ON cw.id=ib.warehouse_id
          WHERE ib.product_id=cp.id AND ib.location_id IS NULL AND ib.variant_id IS NULL AND ($2::uuid IS NULL OR cw.branch_id=$2)) component_stock ON true
        WHERE r.product_id=p.id AND r.active AND r.kind='BUNDLE' GROUP BY r.id
      ) bundle ON true
      LEFT JOIN LATERAL (SELECT
        SUM(b.quantity) FILTER (WHERE b.expires_on < (now() AT TIME ZONE 'Africa/Cairo')::date) AS expired,
        SUM(b.quantity) FILTER (WHERE b.expires_on BETWEEN (now() AT TIME ZONE 'Africa/Cairo')::date AND (now() AT TIME ZONE 'Africa/Cairo')::date+p.expiry_alert_days) AS soon,
        MIN(b.expires_on)::text AS next_date
        FROM inventory_batches b JOIN warehouses w ON w.id=b.warehouse_id
        WHERE b.product_id=p.id AND b.quantity>0 AND ($2::uuid IS NULL OR w.branch_id=$2)) expiry ON true
      ORDER BY p.archived_at NULLS FIRST,p.name,p.id`, [search, branchId]);
    const [units,categories,suppliers,conversions] = await Promise.all([
      query('SELECT id,code,name,dimension,decimal_precision AS "decimalPrecision" FROM units WHERE active ORDER BY dimension,name'),
      query('SELECT id,name FROM product_categories WHERE active ORDER BY name'),
      query('SELECT id,name FROM suppliers WHERE active ORDER BY name'),
      query('SELECT from_unit_id AS "fromUnitId",to_unit_id AS "toUnitId",factor FROM unit_conversions'),
    ]);
    return NextResponse.json({ products: result.rows, lookups: { units:units.rows,categories:categories.rows,suppliers:suppliers.rows,conversions:conversions.rows } });
  } catch (error) { return jsonError(error); }
}

async function save(request: Request, editing: boolean) {
  try {
    const actor = await requirePermission(editing ? 'products.edit' : 'products.create');
    assertSameOrigin(request);
    const body = await readJsonObject(request);
    const product = await saveProduct(body, actor, editing);
    return NextResponse.json(product, { status: editing ? 200 : 201 });
  } catch (error) { return jsonError(error); }
}

export const POST = (request: Request) => save(request, false);
export const PATCH = (request: Request) => save(request, true);

export async function DELETE(request: Request) {
  try {
    const actor = await requirePermission('products.archive');
    assertSameOrigin(request);
    const id = requiredUuid((await readJsonObject(request)).id, 'Product');
    await transaction(async client => {
      const inBundle = await client.query(
        `SELECT 1 FROM recipe_items ri
         JOIN recipes r ON r.id = ri.recipe_id
         WHERE ri.ingredient_product_id = $1 AND r.active AND r.kind = 'BUNDLE'
         LIMIT 1`,
        [id],
      );
      if (inBundle.rowCount) {
        throw new Error('VALIDATION:This product is part of an active bundle. Remove it from active bundles before archiving.');
      }
      const result = await client.query('UPDATE products SET archived_at=now(), updated_by=$2, updated_at=now() WHERE id=$1 AND archived_at IS NULL RETURNING id', [id, actor.id]);
      if (!result.rowCount) throw new Error('VALIDATION:Active product was not found.');
      await client.query("INSERT INTO audit_logs (user_id, action, entity_type, entity_id) VALUES ($1,'PRODUCT_ARCHIVED','product',$2)", [actor.id, id]);
    });
    return NextResponse.json({ ok: true });
  } catch (error) { return jsonError(error); }
}

