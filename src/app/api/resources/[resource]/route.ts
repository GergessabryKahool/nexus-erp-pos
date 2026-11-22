import { readJsonObject } from '@/lib/server/http';
import { NextResponse } from 'next/server';
import { assertActorBranch, assertActorPermission, requireActor } from '@/lib/server/auth';
import { query, transaction } from '@/lib/server/db';
import { assertSameOrigin, jsonError, requiredString, requiredUuid } from '@/lib/server/http';
import { nonNegativeNumber } from '@/lib/domain/validation';
import { resources, resourceScope } from '@/lib/server/resources';
import { convertQuantity } from '@/lib/domain/units';
import { memoryCache } from '@/lib/server/memory-cache';

type Context = { params: Promise<{ resource: string }> };
function definition(key: string) {
  const config = Object.hasOwn(resources, key) ? resources[key] : null;
  if (!config) throw new Error('VALIDATION:Unknown resource.');
  return config;
}

export async function GET(request: Request, context: Context) {
  try {
    const actor=await requireActor();
    const { resource: key } = await context.params;
    const config = definition(key);
    assertActorPermission(actor,config.read);
    const params = new URL(request.url).searchParams;
    const pageValue = params.get('page') || '0';
    if (!/^\d+$/.test(pageValue) || !Number.isSafeInteger(Number(pageValue)) || Number(pageValue) > 10000) {
      throw new Error('VALIDATION:Page must be an integer between 0 and 10000.');
    }
    const page = Number(pageValue);
    const columns = ['r.id', ...config.fields.map(field => field.type === 'date' ? `r.${field.key}::text AS ${field.key}` : `r.${field.key}`)];
    const extraFilter = key === 'recipes'
      ? ` AND r.kind = 'PREPARED'`
      : key === 'recipe-items'
      ? ` AND EXISTS (SELECT 1 FROM recipes rp WHERE rp.id = r.recipe_id AND rp.kind = 'PREPARED')`
      : '';
    const rows = await query(`SELECT ${columns.join(',')} FROM ${config.table} r
      WHERE ($1::uuid IS NULL OR ${resourceScope(config)})${extraFilter} ORDER BY r.id LIMIT 101 OFFSET $2`, [actor.branchId, Math.floor(page) * 100]);
    const lookups: Record<string, { id: string; name: string }[]> = {};
    for (const reference of new Set(config.fields.map(field => field.reference).filter(Boolean))) {
      if (reference === 'products') {
        lookups.products = (await query('SELECT id, name FROM products WHERE archived_at IS NULL ORDER BY name LIMIT 1000')).rows as { id: string; name: string }[];
      } else if(reference==='recipes'){
        lookups.recipes=(await query("SELECT r.id,p.name FROM recipes r JOIN products p ON p.id=r.product_id WHERE r.active AND r.kind='PREPARED' ORDER BY p.name LIMIT 1000")).rows as {id:string;name:string}[];
      } else if (reference) {
        const target = definition(reference);
        lookups[reference] = (await query(`SELECT id, name FROM ${target.table} r WHERE ($1::uuid IS NULL OR ${resourceScope(target)}) ORDER BY name LIMIT 1000`, [actor.branchId])).rows as { id: string; name: string }[];
      }
    }
    const commands = key === 'reservations' ? [
        { action:'reservation-cancel',ar:'تأكيد الحجز',en:'Confirm booking',statuses:['PENDING'],permission:'restaurant.tables',body:{status:'CONFIRMED'} },
        { action:'reservation-cancel',ar:'إلغاء الحجز',en:'Cancel booking',statuses:['PENDING','CONFIRMED'],permission:'restaurant.tables',body:{} },
      ]
      : key === 'stock-reservations' ? [{action:'stock-release',ar:'تحرير الحجز',en:'Release',statuses:['ACTIVE'],permission:'inventory.adjust',body:{}}]
      : key === 'leave' ? [{action:'leave-decision',ar:'اعتماد',en:'Approve',statuses:['PENDING'],permission:'hr.manage',body:{status:'APPROVED'}},{action:'leave-decision',ar:'رفض',en:'Reject',statuses:['PENDING'],permission:'hr.manage',body:{status:'REJECTED'}}]
      : key === 'payroll' ? [{action:'payroll-approve',ar:'اعتماد',en:'Approve',statuses:['DRAFT'],permission:'hr.manage',body:{}}] : [];
    return NextResponse.json({ title: { ar: config.ar, en: config.en }, fields: config.fields, rows: rows.rows.slice(0, 100), hasMore: rows.rows.length > 100, lookups, canEdit:key!=='conversions', commands:commands.filter(command=>actor.permissions.includes('system.admin')||actor.permissions.includes(command.permission)), canWrite: Boolean(config.write && (actor.permissions.includes('system.admin') || actor.permissions.includes(config.write))) });
  } catch (error) { return jsonError(error); }
}

async function save(request: Request, context: Context, editing: boolean) {
  try {
    const actor=await requireActor();
    const { resource: key } = await context.params;
    const config = definition(key);
    if (!config.write) throw new Error('VALIDATION:This ledger is read-only; use its posting workflow.');
    assertActorPermission(actor,config.write);
    assertSameOrigin(request);
    const body = await readJsonObject(request);
    const values: Record<string, unknown> = {};
    for (const field of config.fields) {
      if(field.readOnly)continue;
      const value = body[field.key];
      if (field.type === 'boolean') {
        if(value!==undefined&&typeof value!=='boolean')throw new Error(`VALIDATION:${field.en} must be a boolean.`);
        values[field.key] = value === undefined ? field.default??true : value;
      }
      else if (field.type === 'number') {
        const n = nonNegativeNumber(value, field.en);
        if (n < (field.min || 0) || (field.max !== undefined && n > field.max)) throw new Error(`VALIDATION:${field.en} is outside the allowed range.`);
        values[field.key] = n;
      } else if (field.reference) values[field.key] = value ? requiredUuid(value, field.en) : field.required ? requiredUuid(value, field.en) : null;
      else if (field.options) {
        if (typeof value !== 'string' || !field.options.includes(value)) throw new Error(`VALIDATION:Invalid ${field.en}.`);
        values[field.key] = value;
      } else {
        const text = field.required ? requiredString(value, field.en) : typeof value === 'string' ? value.trim() : '';
        if (text.length > 1000) throw new Error(`VALIDATION:${field.en} is too long.`);
        if (field.type === 'date' && text && (!/^\d{4}-\d{2}-\d{2}$/.test(text) || !Number.isFinite(Date.parse(text)) || new Date(text).toISOString().slice(0, 10) !== text)) throw new Error(`VALIDATION:Invalid ${field.en}.`);
        if (field.type === 'datetime-local' && text && (!/(Z|[+-]\d{2}:\d{2})$/.test(text) || !Number.isFinite(Date.parse(text)))) throw new Error(`VALIDATION:${field.en} requires a timestamp with a timezone.`);
        values[field.key] = text || null;
      }
    }
    if (config.branch && config.branch !== 'id') assertActorBranch(actor, String(values[config.branch]));
    if (key === 'branches' && actor.branchId) throw new Error('VALIDATION:Only a global administrator can change branches.');
    if (key === 'units' && (!Number.isInteger(values.decimal_precision) || Number(values.decimal_precision) > 6)) throw new Error('VALIDATION:Decimal precision must be an integer from 0 to 6.');
    if (key === 'tables' && !Number.isInteger(values.seats)) throw new Error('VALIDATION:Seats must be a whole number.');
    if (key === 'taxes' && Number(values.rate) > 100) throw new Error('VALIDATION:Tax rate cannot exceed 100%.');
    if (key === 'pricing' && values.rule_type === 'PERCENT_DISCOUNT' && Number(values.value) > 100) throw new Error('VALIDATION:Discount cannot exceed 100%.');
    if (key === 'pricing' && (!Number.isInteger(values.priority) || Number(values.priority) > 100_000)) throw new Error('VALIDATION:Priority must be a whole number.');
    if (values.period_end && String(values.period_end) < String(values.period_start)) throw new Error('VALIDATION:End date must be after start date.');
    if (values.ends_on && String(values.ends_on) < String(values.starts_on)) throw new Error('VALIDATION:End date must be after start date.');
    const id = editing ? requiredUuid(body.id, 'Record') : null;
    const result = await transaction(async client => {
      const targetBranch = actor.branchId || (config.branch && config.branch !== 'id' && values[config.branch] ? String(values[config.branch]) : null);
      for (const field of config.fields) {
        const reference = field.reference && resources[field.reference];
        if (reference && values[field.key] && !(await client.query(`SELECT id FROM ${reference.table} r WHERE ($1::uuid IS NULL OR ${resourceScope(reference)}) AND r.id=$2`, [targetBranch, values[field.key]])).rowCount) throw new Error(`VALIDATION:${field.en} is unavailable in your branch.`);
      }
      let before: Record<string, unknown> | null = null;
      if (id) {
        before = (await client.query(`SELECT * FROM ${config.table} r WHERE ($1::uuid IS NULL OR ${resourceScope(config)}) AND id = $2 FOR UPDATE`, [actor.branchId, id])).rows[0];
        if (!before) throw new Error('VALIDATION:Record was not found in your branch.');
        if (key === 'recipes' && before.kind === 'BUNDLE') throw new Error('VALIDATION:Bundle recipes must be managed from Products.');
        if (key === 'recipe-items' && !(await client.query("SELECT 1 FROM recipes WHERE id=$1 AND kind='PREPARED'", [before.recipe_id])).rowCount) throw new Error('VALIDATION:Bundle items must be managed from Products.');
        if(key==='accounts'&&before.system_managed&&(values.code!==before.code||values.account_type!==before.account_type||values.active===false))throw new Error('VALIDATION:System ledger accounts cannot be disabled, recoded or retyped.');
        if(key==='campaigns'&&before.status!=='DRAFT')throw new Error('VALIDATION:Queued campaigns are immutable; create another draft to change the message.');
        if (config.branch && config.branch !== 'id' && before[config.branch] !== values[config.branch]) throw new Error('VALIDATION:A record cannot be moved between branches.');
        if (key === 'units' && before.dimension !== values.dimension) throw new Error('VALIDATION:An existing unit dimension cannot be changed.');
      }
      if (key === 'categories' && values.parent_id) {
        if (id === values.parent_id) throw new Error('VALIDATION:A category cannot be its own parent.');
        if (id && (await client.query(`WITH RECURSIVE descendants AS (SELECT id FROM product_categories WHERE parent_id = $1 UNION SELECT p.id FROM product_categories p JOIN descendants d ON p.parent_id = d.id) SELECT 1 FROM descendants WHERE id = $2`, [id, values.parent_id])).rowCount) throw new Error('VALIDATION:Category hierarchy cannot contain a cycle.');
      }
      if(key==='recipes'){
        const product=(await client.query('SELECT COALESCE(sales_unit_id,inventory_unit_id) AS unit_id FROM products WHERE id=$1 AND archived_at IS NULL',[values.product_id])).rows[0];
        if(!product||product.unit_id!==values.yield_unit_id)throw new Error('VALIDATION:Recipe yield must use the finished product sales unit.');
        if((await client.query("SELECT 1 FROM recipes WHERE product_id=$1 AND active AND kind='BUNDLE' AND ($2::uuid IS NULL OR id<>$2)",[values.product_id,id])).rowCount)throw new Error('VALIDATION:This product already has an active bundle; manage bundles from Products.');
      }
      if(key==='recipe-items'){
        const recipe=(await client.query("SELECT product_id FROM recipes WHERE id=$1 AND active AND kind='PREPARED'",[values.recipe_id])).rows[0];
        const ingredient=(await client.query('SELECT inventory_unit_id FROM products WHERE id=$1 AND archived_at IS NULL AND track_inventory',[values.ingredient_product_id])).rows[0];
        if(!recipe||!ingredient||recipe.product_id===values.ingredient_product_id)throw new Error('VALIDATION:Choose an active prepared recipe and a separate stocked ingredient.');
        await convertQuantity(client,1,String(values.unit_id),ingredient.inventory_unit_id,String(values.ingredient_product_id));
      }
      if(key==='restaurant-modifiers'&&values.ingredient_product_id){
        const ingredient=(await client.query('SELECT inventory_unit_id FROM products WHERE id=$1 AND archived_at IS NULL AND track_inventory',[values.ingredient_product_id])).rows[0];
        if(!ingredient||!values.ingredient_unit_id||Number(values.ingredient_quantity)<=0)throw new Error('VALIDATION:A stock modifier needs an active ingredient, unit and positive quantity.');
        await convertQuantity(client,1,String(values.ingredient_unit_id),ingredient.inventory_unit_id,String(values.ingredient_product_id));
      }
      if(key==='campaigns'&&String(values.subject).length>200)throw new Error('VALIDATION:Campaign subject is limited to 200 characters.');
      if(key==='barcodes'){
        if(!(await client.query('SELECT 1 FROM products WHERE id=$1 AND archived_at IS NULL',[values.product_id])).rowCount)throw new Error('VALIDATION:Choose an active product.');
        const code=String(values.code);
        if(values.symbology==='EAN13'){
          if(!/^\d{13}$/.test(code))throw new Error('VALIDATION:EAN13 requires 13 digits.');
          const sum=code.slice(0,12).split('').reduce((sum,digit,index)=>sum+Number(digit)*(index%2?3:1),0);
          if((10-sum%10)%10!==Number(code[12]))throw new Error('VALIDATION:Invalid EAN13 check digit.');
        }
        if(values.symbology==='CODE128'&&!/^[\x20-\x7e]{1,120}$/.test(code))throw new Error('VALIDATION:CODE128 requires printable ASCII characters.');
        if(values.primary_barcode===true){
          await client.query('UPDATE product_barcodes SET primary_barcode=false WHERE product_id=$1 AND primary_barcode AND ($2::uuid IS NULL OR id<>$2)',[values.product_id,id]);
        }
      }
      if(key==='loyalty-rewards'&&!Number.isInteger(values.points_cost))throw new Error('VALIDATION:Reward points must be a whole number.');
      if (key === 'conversions') {
        if (values.from_unit_id === values.to_unit_id) throw new Error('VALIDATION:Choose two different units.');
        const units = await client.query('SELECT dimension FROM units WHERE id=ANY($1::uuid[]) AND active=true', [[values.from_unit_id, values.to_unit_id]]);
        if (units.rowCount !== 2 || units.rows[0].dimension !== units.rows[1].dimension) throw new Error('VALIDATION:Units must be active and have the same dimension.');
        if (id) throw new Error('VALIDATION:Existing conversion factors are immutable to preserve historical quantities.');
        if ((await client.query('SELECT 1 FROM unit_conversions WHERE from_unit_id=$1 AND to_unit_id=$2', [values.to_unit_id, values.from_unit_id])).rowCount) throw new Error('VALIDATION:The reverse conversion already exists.');
      }
      const columns = Object.keys(values);
      const data = Object.values(values);
      const row = id
        ? await client.query(`UPDATE ${config.table} SET ${columns.map((column, i) => `${column}=$${i + 1}`).join(',')} WHERE id=$${data.length + 1} RETURNING id`, [...data, id])
        : await client.query(`INSERT INTO ${config.table} (${columns.join(',')}) VALUES (${columns.map((_, i) => `$${i + 1}`).join(',')}) RETURNING id`, data);
      await client.query('INSERT INTO audit_logs (user_id, action, entity_type, entity_id, before_data, after_data) VALUES ($1,$2,$3,$4,$5,$6)', [actor.id, editing ? 'RESOURCE_UPDATED' : 'RESOURCE_CREATED', key, row.rows[0].id, before ? JSON.stringify(before) : null, JSON.stringify(values)]);
      if(key==='branches'&&!editing)await client.query("INSERT INTO online_couriers(branch_id,name,provider_code,created_by) VALUES($1,'Turbo — شركة الشحن','TURBO',$2) ON CONFLICT(branch_id,provider_code) DO NOTHING",[row.rows[0].id,actor.id]);
      return row.rows[0];
    });
    if (['branches', 'warehouses', 'units'].includes(key)) {
      memoryCache.invalidateTag(key);
    }
    return NextResponse.json(result, { status: editing ? 200 : 201 });
  } catch (error) { return jsonError(error); }
}
export const POST = (request: Request, context: Context) => save(request, context, false);
export const PATCH = (request: Request, context: Context) => save(request, context, true);
