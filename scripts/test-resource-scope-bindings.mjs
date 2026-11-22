import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {execFile as execute} from 'node:child_process';
import {promisify} from 'node:util';
import {readFile,writeFile} from 'node:fs/promises';
import {testResourcePermissionBindings} from './test-resource-permission-bindings.mjs';
import {testPostingPermissionBindings} from './test-posting-permission-bindings.mjs';
const execFile=promisify(execute),folder='docs/audit/phase-closure-20261025';

export async function testResourceScopeBindings(ctx){
 const{request,check,database,main,other,warehouse,otherWarehouse,unit}=ctx;
 const evidenceFiles=['permission-resources.json','permission-posting-actions.json'],originalEvidence=new Map(await Promise.all(evidenceFiles.map(async file=>[file,await readFile(`${folder}/${file}`)])));
 const sessions={resourceSessionCache:new Map(),postingSessionCache:new Map()};
 const ownContext={...ctx,...sessions},counterpart={...ctx,...sessions,main:other,other:main,warehouse:otherWarehouse,otherWarehouse:warehouse};
 try{
  // Reuse real valid lifecycle fixtures for both branches, without substituting
  // application handlers or responses. Preserve the original independent runs.
  for(const[label,branchContext]of[['main',ownContext],['other',counterpart]]){await testResourcePermissionBindings(branchContext);await writeFile(`${folder}/resource-scope-setup-resources-${label}.json`,await readFile(`${folder}/permission-resources.json`));}
  // End independent pricing/loyalty setup fixtures before starting the separate
  // posting scenarios (one active loyalty program per branch). No security
  // enforcement is disabled; this entire database is a generated test fixture.
  await database.query('UPDATE pricing_rules SET active=false');
  await database.query('DELETE FROM loyalty_rewards');await database.query('DELETE FROM loyalty_programs');
  for(const[label,branchContext]of[['main',ownContext],['other',counterpart]]){await testPostingPermissionBindings(branchContext);await writeFile(`${folder}/resource-scope-setup-posting-${label}.json`,await readFile(`${folder}/permission-posting-actions.json`));}
  const product=(await database.query("SELECT id FROM products WHERE sku='TEST-ITEM-001'")).rows[0];
  for(const branch of [main,other])await request('/api/labels',{productId:product.id,branchId:branch.id,count:1,format:'QR'},201);
  const{stdout}=await execFile(process.execPath,['--import','tsx','--input-type=module','-e',"const m=await import('./src/lib/server/resources.ts');console.log(JSON.stringify(m.resources||m.default.resources));"],{windowsHide:true,maxBuffer:1024*1024});
  const definitions=JSON.parse(stdout),permissions=[...new Set(Object.values(definitions).flatMap(value=>[value.read,...value.write?[value.write]:[]]))].sort(),suffix=randomBytes(5).toString('hex');assert.ok(!permissions.includes('system.admin'));
  async function actor(label,branchId){const username='scope-'+label+'-'+suffix,password=randomBytes(24).toString('base64url');await request('/api/users',{username,displayName:label,password,branchId,permissions},201);const login=await request('/api/auth/login',{username,password},200,'POST',''),cookie=login.response.headers.get('set-cookie').split(';')[0],me=(await request('/api/me',undefined,200,'GET',cookie)).data.actor;assert.equal(me.branchId,branchId);assert.deepEqual(me.permissions.slice().sort(),permissions);return cookie;}
  const ownCookie=await actor('main',main.id),otherCookie=await actor('other',other.id),rows=[];
  // This independent relation map follows database ownership, rather than
  // importing/reusing resourceScope(), the function under examination.
  function predicate(config){if(config.branch)return `r.${config.branch}=$1`;const relations={warehouse:['warehouse_id','warehouses','branch_id'],employee:['employee_id','employees','branch_id'],user:['user_id','users','branch_id'],applicant:['applicant_id','hr_applicants','branch_id'],campaign:['campaign_id','marketing_campaigns','branch_id'],loyalty:['account_id','loyalty_accounts','branch_id']};const relation=relations[config.scope];return relation?`r.${relation[0]} IN(SELECT id FROM ${relation[1]} WHERE ${relation[2]}=$1)`:'true';}
  async function all(resource,cookie){const rows=[];let fields;for(let page=0;page<100;page++){const data=(await request('/api/resources/'+resource+'?page='+page,undefined,200,'GET',cookie)).data;fields=data.fields;rows.push(...data.rows);if(!data.hasMore)return{rows,fields};}throw Error('Unexpected fixture pagination volume');}
  for(const[resource,config]of Object.entries(definitions))await check(`resource scope ${resource}: both branch readers match persisted ownership and foreign object updates cannot mutate`,async()=>{
   const own=await all(resource,ownCookie),foreign=await all(resource,otherCookie),scoped=Boolean(config.branch||config.scope);
   const expected=async branchId=>(await database.query(`SELECT r.id FROM ${config.table} r WHERE ${predicate(config)}`,scoped?[branchId]:[])).rows.map(row=>row.id).sort();
   assert.deepEqual(own.rows.map(row=>row.id).sort(),await expected(main.id));assert.deepEqual(foreign.rows.map(row=>row.id).sort(),await expected(other.id));
   const evidence={resource,policy:config.branch?'direct branch':config.scope||'global catalog',mainRows:own.rows.length,otherRows:foreign.rows.length,completePaginatedApiMatchesIndependentSql:true,foreignMutation:'not exposed or global catalog'};
   if(scoped){assert.ok(own.rows.length>0,resource+': missing own positive fixture');assert.ok(foreign.rows.length>0,resource+': missing foreign positive fixture');const foreignIds=new Set(foreign.rows.map(row=>row.id));assert.ok(own.rows.every(row=>!foreignIds.has(row.id)),resource+': branch readers overlap');
    if(config.write){const ownRow=own.rows[0],target=foreign.rows[0],before=(await database.query(`SELECT * FROM ${config.table} WHERE id=$1`,[target.id])).rows[0],body={id:target.id};for(const field of own.fields)if(!field.readOnly)body[field.key]=ownRow[field.key];for(const key of ['code','employee_number','contract_number','asset_number','account_number'])if(Object.hasOwn(body,key))body[key]='SCOPE-'+randomUUID();await request('/api/resources/'+resource,body,400,'PATCH',ownCookie);assert.deepEqual((await database.query(`SELECT * FROM ${config.table} WHERE id=$1`,[target.id])).rows[0],before);evidence.foreignMutation='HTTP400, own valid references + foreign record ID, SQL unchanged';}
   }else assert.deepEqual(own.rows.map(row=>row.id).sort(),foreign.rows.map(row=>row.id).sort());
   rows.push(evidence);await writeFile(`${folder}/resource-scope-bindings.json`,JSON.stringify({at:new Date().toISOString(),buildId:(await readFile('.next/BUILD_ID','utf8')).trim(),realHttpAndSql:true,applicationApisMocked:false,generatedDatabaseOnly:true,allProviderCallsDisabled:true,scopeRows:rows.length,rows},null,2)+'\n');
  });
 }finally{for(const[file,bytes]of originalEvidence)await writeFile(`${folder}/${file}`,bytes);}
}
