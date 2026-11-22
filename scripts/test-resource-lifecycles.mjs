import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {execFile as execute} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdir,writeFile} from 'node:fs/promises';
const execFile=promisify(execute);

export async function testResourceLifecycles({request,check,database,main,unit}) {
  // Import only the pure server-owned resource definitions, never an application
  // DB connection. Fixtures exercise the actual HTTP handlers and persisted rows.
  const {stdout}=await execFile(process.execPath,['--import','tsx','--input-type=module','-e',"const m=await import('./src/lib/server/resources.ts'); console.log(JSON.stringify(m.resources||m.default.resources));"],{windowsHide:true,maxBuffer:1024*1024});
  const definitions=JSON.parse(stdout),suffix=randomBytes(4).toString('hex'),coverage=[];
  const product=async(label,extra={})=>(await request('/api/products',{sku:`RESOURCE-${label}-${suffix}`,name:`Resource ${label}`,inventoryUnitId:unit.id,salesUnitId:unit.id,branchId:main.id,price:10,cost:4,taxRate:0,...extra},201)).data;
  const component=await product('ingredient'),finished=await product('finished',{trackInventory:false});
  const ids={branches:main.id,units:unit.id,products:component.id};
  const order=['branches','warehouses','units','conversions','categories','suppliers','customers','accounts','analytical','taxes','banks','assets','budgets','employees','tables','pricing','loyalty-programs','loyalty-rewards','campaigns','restaurant-modifiers','recipes','recipe-items','barcodes','applicants','interviews','goals','reviews','contracts'];
  assert.deepEqual(order.slice().sort(),Object.keys(definitions).filter(key=>definitions[key].write).sort(),'Every writable resource must have an explicit lifecycle case.');
  for(const key of order){
    const config=definitions[key],body={};
    for(const field of config.fields){
      if(field.readOnly)continue;
      if(field.reference)body[field.key]=field.required?(ids[field.reference]||unit.id):null;
      else if(field.type==='boolean')body[field.key]=true;
      else if(field.options)body[field.key]=field.options[0];
      else if(field.type==='number')body[field.key]=Math.max(field.min||0,field.key==='decimal_precision'?0:1);
      else if(field.type==='date')body[field.key]='2026-10-01';
      else if(field.type==='datetime-local')body[field.key]='2026-10-25T12:00:00.000Z';
      else body[field.key]=`Audit ${suffix}`;
    }
    for(const field of ['code','employee_number','contract_number','asset_number','account_number'])if(Object.hasOwn(body,field))body[field]=`R-${key}-${suffix}`;
    if(key==='conversions'){body.from_unit_id=ids['new-unit'];body.to_unit_id=unit.id;body.factor=2;}
    if(key==='recipes'){body.product_id=finished.id;body.yield_unit_id=unit.id;}
    if(key==='recipe-items'){body.recipe_id=ids.recipes;body.ingredient_product_id=component.id;body.unit_id=unit.id;}
    if(key==='barcodes'){body.product_id=component.id;body.unit_id=unit.id;body.symbology='CODE128';body.primary_barcode=false;}
    if(key==='restaurant-modifiers'){body.product_id=finished.id;body.ingredient_product_id=component.id;body.ingredient_unit_id=unit.id;body.ingredient_quantity=1;}
    if(key==='contracts')body.ends_on='2027-10-01';
    if(key==='budgets')body.period_end='2026-10-31';
    if(key==='campaigns')body.group_code=null;
    await check(`resource ${key}: create, read, update or immutable rejection, validation, persistence and delete contract`,async()=>{
      const created=(await request('/api/resources/'+key,body,201)).data;
      assert.ok(created.id);ids[key]=created.id;
      if(key==='units'){ids['new-unit']=created.id;ids.units=unit.id;}
      if(key==='branches')ids.branches=main.id;
      const stored=(await database.query(`SELECT * FROM ${config.table} WHERE id=$1`,[created.id])).rows[0];assert.ok(stored);
      const fetched=(await request('/api/resources/'+key)).data.rows.find(row=>row.id===created.id);assert.ok(fetched);
      const changed={...body,id:created.id};
      const changeField=config.fields.find(field=>field.key==='name')||config.fields.find(field=>field.key==='notes')||config.fields.find(field=>field.type==='number')||config.fields.find(field=>!field.reference&&!field.readOnly&&field.type!=='boolean');
      if(changeField){const field=changeField.key;changed[field]=changeField.type==='number'?Number(body[field])+1:`Updated ${suffix}`;}
      if(key==='conversions'){
        await request('/api/resources/'+key,changed,400,'PATCH');
        assert.deepEqual((await database.query(`SELECT * FROM ${config.table} WHERE id=$1`,[created.id])).rows[0],stored);
      }else{
        await request('/api/resources/'+key,changed,200,'PATCH');
        const after=(await database.query(`SELECT * FROM ${config.table} WHERE id=$1`,[created.id])).rows[0];
        const field=changeField.key;
        assert.equal(changeField.type==='number'?Number(after[field]):after[field],changed[field]);
        const reread=(await request('/api/resources/'+key)).data.rows.find(row=>row.id===created.id);assert.ok(reread);assert.equal(changeField.type==='number'?Number(reread[field]):reread[field],changed[field]);
      }
      const beforeRejected=(await database.query(`SELECT COUNT(*)::int AS n FROM ${config.table}`)).rows[0].n;
      await request('/api/resources/'+key,{},400);
      await request('/api/resources/'+key,{...body,id:randomUUID()},400,'PATCH');
      await request('/api/resources/'+key,{id:created.id},405,'DELETE');
      assert.equal((await database.query(`SELECT COUNT(*)::int AS n FROM ${config.table}`)).rows[0].n,beforeRejected);
      const audits=(await database.query("SELECT action FROM audit_logs WHERE entity_type=$1 AND entity_id=$2 AND action IN ('RESOURCE_CREATED','RESOURCE_UPDATED')",[key,created.id])).rows;
      assert.equal(audits.filter(row=>row.action==='RESOURCE_CREATED').length,1);
      assert.equal(audits.filter(row=>row.action==='RESOURCE_UPDATED').length,key==='conversions'?0:1);
      coverage.push({resource:key,table:config.table,create:'pass',read:'pass',update:key==='conversions'?'intentionally immutable; rejected':'pass',delete:'not exposed; HTTP405 verified',validation:'empty create and unknown update rejected without row-count change',persistence:'direct SQL and fresh API read',status:'pass'});
    });
  }
  for(const [key,config] of Object.entries(definitions)){
    await check(`resource ${key}: anonymous access rejected${config.write?'':'; ledger writes rejected'}`,async()=>{
      const listed=(await request('/api/resources/'+key)).data;assert.ok(Array.isArray(listed.rows));
      await request('/api/resources/'+key,undefined,401,'GET','');
      if(!config.write){
        await request('/api/resources/'+key,{},400);
        await request('/api/resources/'+key,{id:randomUUID()},400,'PATCH');
        coverage.push({resource:key,table:config.table,create:'read-only ledger; HTTP400 verified',read:'pass (authenticated)',update:'read-only ledger; HTTP400 verified',delete:'not exposed',status:'pass'});
      }
    });
  }
  // The pricing lifecycle deliberately creates an active branch-wide rule.
  // End that independent fixture before reward tests expect the product's 10 EGP price.
  const pricingRow=(await request('/api/resources/pricing')).data.rows.find(row=>row.id===ids.pricing);
  await request('/api/resources/pricing',{...pricingRow,active:false},200,'PATCH');
  const action=(key,body,expected=201)=>request('/api/actions/'+key,body,expected);
  await check('reward cancellation restores the original points once and rejects a new cancellation',async()=>{
    await request('/api/inventory/movements',{warehouseId:(await database.query('SELECT id FROM warehouses WHERE branch_id=$1 AND active ORDER BY code LIMIT 1',[main.id])).rows[0].id,productId:component.id,unitId:unit.id,quantity:5,unitCost:4,movementType:'RECEIPT'},201);
    const warehouse=(await database.query('SELECT id FROM warehouses WHERE branch_id=$1 AND active ORDER BY code LIMIT 1',[main.id])).rows[0];
    await request('/api/sales',{branchId:main.id,warehouseId:warehouse.id,customerId:ids.customers,items:[{productId:component.id,unitId:unit.id,quantity:1}],payments:[{method:'CARD',amount:10}]},201);
    const points=async()=>Number((await database.query('SELECT balance FROM loyalty_accounts WHERE branch_id=$1 AND customer_id=$2',[main.id,ids.customers])).rows[0].balance);
    const before=await points();assert.equal(before,10);
    const coupon=(await action('reward-redeem',{branchId:main.id,customerId:ids.customers,rewardId:ids['loyalty-rewards']})).data;
    assert.equal(await points(),9);
    const body={requestKey:randomUUID(),id:coupon.id};
    await action('reward-cancel',body);await action('reward-cancel',body);assert.equal(await points(),10);
    await action('reward-cancel',{...body,requestKey:randomUUID()},400);
    assert.equal((await database.query('SELECT status FROM reward_coupons WHERE id=$1',[coupon.id])).rows[0].status,'CANCELLED');
  });
  await check('gift-card block and reactivation persist and idempotent retry cannot flip the saved result',async()=>{
    const card=(await action('gift-issue',{branchId:main.id,value:50,method:'CARD'})).data;
    const body={requestKey:randomUUID(),id:card.id,status:'BLOCKED'};
    await action('gift-toggle',body);await action('gift-toggle',body);
    assert.equal((await database.query('SELECT active FROM gift_cards WHERE id=$1',[card.id])).rows[0].active,false);
    await action('gift-toggle',{...body,status:'ACTIVE'},409);
    await action('gift-toggle',{...body,requestKey:randomUUID(),status:'ACTIVE'});
    assert.equal((await database.query('SELECT active FROM gift_cards WHERE id=$1',[card.id])).rows[0].active,true);
  });
  await check('batch expiry action persists a valid calendar date and rejects an impossible date without mutation',async()=>{
    await action('batch-enable',{productId:component.id});
    const batch=(await database.query('SELECT id FROM inventory_batches WHERE product_id=$1 ORDER BY id LIMIT 1',[component.id])).rows[0];assert.ok(batch);
    await action('batch-expiry',{id:batch.id,expiresOn:'2099-02-28'});
    await action('batch-expiry',{id:batch.id,expiresOn:'2026-02-30'},400);
    assert.equal((await database.query('SELECT expires_on::text AS date FROM inventory_batches WHERE id=$1',[batch.id])).rows[0].date,'2099-02-28');
  });
  await check('approved payroll payout posts one real balanced ledger entry and preserves PAID state on retry',async()=>{
    const payroll=(await action('payroll-run',{employeeId:ids.employees,from:'2026-10-01',to:'2026-10-31',deductions:0})).data;
    await action('payroll-approve',{id:payroll.id});
    const body={requestKey:randomUUID(),id:payroll.id,method:'CARD'};
    await action('payroll-pay',body);await action('payroll-pay',body);
    await action('payroll-pay',{...body,requestKey:randomUUID()},400);
    assert.equal((await database.query('SELECT status FROM payroll WHERE id=$1',[payroll.id])).rows[0].status,'PAID');
    const posted=(await database.query("SELECT j.id,SUM(l.debit) AS debit,SUM(l.credit) AS credit FROM journal_entries j JOIN journal_lines l ON l.journal_entry_id=j.id WHERE reference_type='payroll_payment' AND reference_id=$1 GROUP BY j.id",[payroll.id])).rows;
    assert.equal(posted.length,1);assert.equal(Number(posted[0].debit),1);assert.equal(Number(posted[0].credit),1);
  });
  await check('manual journal uses requested accounts, amount and date and retries without a duplicate posting',async()=>{
    const accounts=(await database.query("SELECT id,code FROM accounts WHERE code IN ('SYS-BANK','SYS-SALES') AND active")).rows;assert.equal(accounts.length,2);
    const body={requestKey:randomUUID(),branchId:main.id,date:'2026-10-01',debitAccountId:accounts.find(row=>row.code==='SYS-BANK').id,creditAccountId:accounts.find(row=>row.code==='SYS-SALES').id,amount:25,memo:'تجربة قيد حقيقي على قاعدة معزولة'};
    const journal=(await action('journal',body)).data;assert.deepEqual((await action('journal',body)).data,journal);
    const actual=(await database.query('SELECT j.entry_date::text AS date,l.account_id,l.debit,l.credit FROM journal_entries j JOIN journal_lines l ON l.journal_entry_id=j.id WHERE j.id=$1 ORDER BY l.account_id',[journal.id])).rows;
    assert.equal(actual.length,2);assert.ok(actual.every(row=>row.date==='2026-10-01'));
    assert.equal(Number(actual.find(row=>row.account_id===body.debitAccountId).debit),25);
    assert.equal(Number(actual.find(row=>row.account_id===body.creditAccountId).credit),25);
  });
  await mkdir('docs/audit/full-20261024',{recursive:true});
  await writeFile('docs/audit/full-20261024/resource-crud-coverage.json',JSON.stringify({at:new Date().toISOString(),resourceCount:Object.keys(definitions).length,writableResources:order.length,coverage},null,2));
}
