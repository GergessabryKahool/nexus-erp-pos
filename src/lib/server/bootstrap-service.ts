import { query } from '@/lib/server/db';
import { assertActorBranch, AuthorizationError, type Actor } from '@/lib/server/auth';
import { applyPricingRule, type PricingRuleInput } from '@/lib/domain/pricing';
import { memoryCache } from '@/lib/server/memory-cache';
import { boundedText, enumValue, optionalUuid } from '@/lib/domain/request-validation';

export async function getBootstrapData(actor: Actor, params: URLSearchParams) {
  if(!actor.permissions.length)throw new AuthorizationError('Your account is awaiting administrator approval.');
  const allowed=['branchId','branchName','catalog','customerId','productSearch','cartProductIds'];
  for(const key of params.keys())if(!allowed.includes(key)||params.getAll(key).length!==1)throw new Error('VALIDATION:Unknown or duplicate bootstrap query field.');
  optionalUuid(params.get('branchId'),'Branch');
  optionalUuid(params.get('customerId'),'Customer');
  boundedText(params.get('branchName'),'Branch name',200);
  if(params.has('catalog'))enumValue(params.get('catalog'),['full','summary'],'Catalog mode');

    // Pages are bounded. Give the active cart priority when refreshing its
    // branch or customer prices, without relaxing archive or access filters.
    const cartIds=params.has('cartProductIds') ? params.get('cartProductIds')!.split(',') : [];
    if(cartIds.length>100 || cartIds.some(id=>!optionalUuid(id,'Cart product'))) {
      throw new Error('VALIDATION:Invalid cart product list.');
    }
    const productSearch=boundedText(params.get('productSearch'),'Product search',120) || '';
    const branchName = params.get('branchName');
    const includeCatalog = params.get('catalog') !== 'summary' || params.has('customerId');
    const requestedBranch = params.get('branchId') || (branchName && branchName !== 'كل الفروع' ? (await query<{id:string}>('SELECT id FROM branches WHERE name=$1 AND active=true AND ($2::uuid IS NULL OR id=$2) LIMIT 1', [branchName, actor.branchId])).rows[0]?.id : null);
    if (requestedBranch) assertActorBranch(actor, requestedBranch);
    const branchId = requestedBranch || actor.branchId || (await query<{ id: string }>("SELECT id FROM branches WHERE active=true ORDER BY (code='MAIN') DESC,name LIMIT 1")).rows[0]?.id || null;
    const can = (...permissions: string[]) => actor.permissions.includes('system.admin') || permissions.some(permission => actor.permissions.includes(permission));
    const customerId=params.get('customerId');
    if(customerId&&!can('sales.create','customers.view','restaurant.orders'))throw new Error('VALIDATION:Customer pricing is unavailable.');
    const customer=customerId?(await query('SELECT group_code FROM customers WHERE id=$1 AND active',[customerId])).rows[0]:null;
    if(customerId&&!customer)throw new Error('VALIDATION:Active customer was not found.');
    const [branchesRows, warehousesRows, unitsRows, products, shifts, tables] = await Promise.all([
      memoryCache.getOrSet(`branches:active:${actor.branchId || 'all'}`, async () => {
        return (await query<{ id: string; code: string; name: string }>('SELECT id, code, name FROM branches WHERE active = true AND ($1::uuid IS NULL OR id = $1) ORDER BY name', [actor.branchId])).rows;
      }, 60_000, 'branches'),
      memoryCache.getOrSet(`warehouses:active:${actor.branchId || 'all'}`, async () => {
        return (await query<{ id: string; branchId: string; code: string; name: string }>('SELECT id, branch_id AS "branchId", code, name FROM warehouses WHERE active = true AND ($1::uuid IS NULL OR branch_id = $1) ORDER BY name', [actor.branchId])).rows;
      }, 60_000, 'warehouses'),
      memoryCache.getOrSet('units:active', async () => {
        return (await query<{ id: string; code: string; name: string; dimension: string; decimalPrecision: number }>('SELECT id, code, name, dimension, decimal_precision AS "decimalPrecision" FROM units WHERE active = true ORDER BY dimension, code')).rows;
      }, 120_000, 'units'),
      includeCatalog ? query(`SELECT p.id, p.sku, p.name, p.inventory_unit_id AS "inventoryUnitId", p.sales_unit_id AS "salesUnitId", p.purchase_unit_id AS "purchaseUnitId",
        su.code AS "salesUnitCode", su.name AS "salesUnitName", p.tax_rate AS "taxRate",p.track_batches AS "trackBatches",
        COALESCE(bundle.enabled,false) AS "bundleEnabled",COALESCE(bundle.items,'[]'::jsonb) AS "bundleComponents",
        pp.price AS "basePrice",pp.cost AS cost,rule.rule_type AS "ruleType",rule.value AS "ruleValue",rule.minimum_margin_percent AS "minimumMargin",rule.rounding_step AS "roundingStep",
        pp.price IS NOT NULL AS "hasPrice", CASE WHEN bundle.enabled THEN COALESCE(bundle.stock,0) ELSE COALESCE(stock.quantity,0) END AS stock,
        COALESCE((SELECT jsonb_agg(code) FROM product_barcodes b WHERE b.product_id=p.id AND (b.unit_id IS NULL OR b.unit_id=p.sales_unit_id)),'[]') AS barcodes,
        COALESCE(c.name, 'المنتجات') AS "categoryName",
        p.device_details AS "deviceDetails" FROM (
          SELECT p.* FROM products p
          WHERE p.archived_at IS NULL AND p.sales_unit_id IS NOT NULL
            AND ($3 = '' OR strpos(lower(concat_ws(' ',p.name,p.sku,p.device_details::text)),lower($3)) > 0
              OR EXISTS (SELECT 1 FROM product_barcodes b WHERE b.product_id=p.id
                AND (b.unit_id IS NULL OR b.unit_id=p.sales_unit_id) AND strpos(lower(b.code),lower($3)) > 0))
          ORDER BY (p.id=ANY($4::uuid[])) DESC,p.name,p.id LIMIT 500
        ) p JOIN units su ON su.id = p.sales_unit_id
        LEFT JOIN product_categories c ON c.id = p.category_id
        LEFT JOIN LATERAL (
          SELECT price, cost FROM product_prices
          WHERE product_id = p.id AND unit_id = p.sales_unit_id
            AND (branch_id = $1 OR branch_id IS NULL)
            AND effective_from <= now() AND (effective_to IS NULL OR effective_to > now())
          ORDER BY (branch_id IS NOT NULL) DESC, effective_from DESC LIMIT 1
        ) pp ON true
        LEFT JOIN LATERAL (
          SELECT rule_type, value, minimum_margin_percent,rounding_step FROM pricing_rules
          WHERE active = true AND effective_from <= now() AND (effective_to IS NULL OR effective_to > now())
            AND (branch_id IS NULL OR branch_id = $1)
            AND (category_id IS NULL OR category_id = p.category_id)
            AND (customer_group IS NULL OR customer_group=$2)
          ORDER BY priority DESC, effective_from DESC LIMIT 1
        ) rule ON true
        LEFT JOIN LATERAL (
          SELECT SUM(ib.quantity - ib.reserved_quantity)::numeric AS quantity FROM inventory_balances ib
          JOIN warehouses w ON w.id = ib.warehouse_id
          WHERE ib.product_id = p.id AND ($1::uuid IS NULL OR w.branch_id = $1)
        ) stock ON true
        LEFT JOIN LATERAL (
          SELECT true AS enabled,GREATEST(0,MIN(FLOOR(COALESCE(component_stock.quantity,0)/ri.quantity)))::numeric AS stock,
            jsonb_agg(jsonb_build_object('productId',cp.id,'name',cp.name,'sku',cp.sku,'quantity',ri.quantity,
              'unitName',cu.name,'requiresDeviceScan',(COALESCE(cp.device_details->>'serial','')<>'' OR COALESCE(cp.device_details->>'imei1','')<>'' OR COALESCE(cp.device_details->>'imei2','')<>'')) ORDER BY cp.name) AS items
          FROM recipes r JOIN recipe_items ri ON ri.recipe_id=r.id
          JOIN products cp ON cp.id=ri.ingredient_product_id JOIN units cu ON cu.id=cp.inventory_unit_id
          LEFT JOIN LATERAL (SELECT SUM(ib.quantity-ib.reserved_quantity) AS quantity FROM inventory_balances ib JOIN warehouses cw ON cw.id=ib.warehouse_id
            WHERE ib.product_id=cp.id AND ib.location_id IS NULL AND ib.variant_id IS NULL
              AND ($1::uuid IS NULL OR cw.id=(SELECT id FROM warehouses WHERE active AND branch_id=$1 ORDER BY name LIMIT 1))) component_stock ON true
          WHERE r.product_id=p.id AND r.active AND r.kind='BUNDLE' GROUP BY r.id
        ) bundle ON true
        ORDER BY p.name,p.id`, [branchId,customer?.group_code||null,productSearch,cartIds]) : Promise.resolve({ rows: [] as Record<string, any>[] }),
      query(
        `SELECT s.id, s.cash_register_id AS "cashRegisterId", s.status,
           r.branch_id AS "branchId", b.name AS "branchName", r.name AS "registerName"
         FROM shifts s
         JOIN cash_registers r ON r.id = s.cash_register_id
         JOIN branches b ON b.id = r.branch_id
         WHERE s.user_id = $1 AND s.status = 'OPEN'
           AND ($3::uuid IS NULL OR r.branch_id = $3)
         ORDER BY (r.branch_id = $2) DESC, s.opened_at DESC
         LIMIT 2`,
        [actor.id, branchId, actor.branchId],
      ),
      query(`SELECT id, branch_id AS "branchId", code, name, seats, status
        FROM restaurant_tables
        WHERE ($1::uuid IS NULL OR branch_id = $1)
        ORDER BY name`, [actor.branchId])
    ]);
    const customers = includeCatalog && can('customers.view', 'sales.create') ? (await query('SELECT id, name FROM customers WHERE active=true ORDER BY name LIMIT 1000')).rows : [];
    for(const product of products.rows){product.price=product.hasPrice?applyPricingRule(Number(product.basePrice),Number(product.cost),product.ruleType?{ruleType:product.ruleType as PricingRuleInput['ruleType'],value:Number(product.ruleValue),minimumMarginPercent:product.minimumMargin===null?null:Number(product.minimumMargin),roundingStep:Number(product.roundingStep)}:undefined):0;for(const key of ['basePrice','cost','ruleType','ruleValue','minimumMargin','roundingStep'])delete product[key];}
    const coupons=customerId?(await query("SELECT c.id,c.amount,r.name FROM reward_coupons c JOIN loyalty_rewards r ON r.id=c.reward_id WHERE c.customer_id=$1 AND c.branch_id=$2 AND c.status='AVAILABLE' ORDER BY c.created_at",[customerId,branchId])).rows:[];
    const appSettings = await memoryCache.getOrSet('settings:application', async () => {
      const row = (await query<{ value: Record<string, unknown> }>("SELECT value FROM settings WHERE key='application' AND branch_id IS NULL")).rows[0];
      return {
        company: 'Nexus POS', legalName: '', phone: '', email: '', address: '',
        receiptFooter: 'شكرًا لزيارتكم', systemMode: 'hybrid', currency: 'EGP',
        allowCredit: true, customerRequired: false, maxDiscount: 100,
        printAfterSale: false, holdSales: true, barcodeAutoFocus: true, tax: 14, allowNegativeStock: false,
        ...(row?.value || {}),
      };
    }, 60_000, 'settings');
    const preferences=(await query('SELECT value FROM user_preferences WHERE user_id=$1',[actor.id])).rows[0]?.value||{};
    const branches = [...branchesRows];
    const warehouses = [...warehousesRows];
    branches.sort((a, b) => Number(b.id === branchId) - Number(a.id === branchId));
    warehouses.sort((a, b) => Number(b.branchId === branchId) - Number(a.branchId === branchId));
    const branchOpenShift = shifts.rows.find(s => s.branchId === branchId) ?? null;
    const anyOpenShift = shifts.rows[0] ?? null;
    return { actor, catalogLoaded: includeCatalog, selectedBranchId: branchId, customers,coupons,appSettings,preferences, branches, warehouses, units: unitsRows,
      products: can('products.view', 'sales.create', 'online.import', 'inventory.view', 'purchases.view', 'purchases.create', 'purchases.receive', 'restaurant.orders', 'restaurant.kitchen') ? products.rows : [],
      openShift: branchOpenShift, anyOpenShift, tables: can('restaurant.tables', 'restaurant.orders', 'restaurant.kitchen') ? tables.rows : [] };
}
