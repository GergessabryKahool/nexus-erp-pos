// Combine static declarations with explicit evidence, never infer a business
// pass from a button being present or from its parent page loading.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { permissionCatalog } from '../src/lib/permissions';
import { supervisorPermissions,customerServicePermissions,supportApproverPermissions } from '../src/lib/role-presets';
import { actions } from '../src/lib/server/actions';
import { resources } from '../src/lib/server/resources';
import { workflowViews } from '../src/lib/view-routing';

const full='docs/audit/'+(process.env.AUDIT_RUN_ID||'full-20261024');
const phase='docs/audit/phase-closure-20261025';
async function json(path:string) {
  try {return JSON.parse(await readFile(path,'utf8'));}
  catch(err){if((err as NodeJS.ErrnoException).code==='ENOENT')return null;throw err;}
}
function table(name:string,headers:string[],rows:unknown[][]) {
  const line=(cells:unknown[])=>'| '+cells.map(cell=>String(cell??'').replaceAll('|','&#124;').replace(/\s+/g,' ')).join(' | ')+' |';
  return ['## '+name,'',line(headers),line(headers.map(()=>'---')),...rows.map(line),''].join('\n');
}
async function main(){
 const map=await json(full+'/inventory.json');
 if(!map)throw new Error('Run npm run audit:inventory first.');
 const audit=await json(full+'/browser-playwright-results.json');
 const nav=await json(phase+'/navigation-browser.json');
 const reads=await json(phase+'/permission-resources.json');
 const posts=await json(phase+'/permission-posting-actions.json');
 const scope=await json(phase+'/resource-scope-bindings.json');
 const database=await json('review-results/schema.json');
 const status=(test:unknown)=>test===undefined?'NOT TESTED':test?'PASSED':'FAILED';
 const lookup=(rows:any[],key:string,id:string)=>rows?.find(row=>row[key]===id);
 const methods=map.apis.flatMap((api:any)=>api.methods.map((m:any)=>{
   const template=api.route.replace(/\[[^\]]+\]/g,'[^/]+');
   const pattern=new RegExp('^'+m.method+' '+template+'$');
   const count=Object.keys(audit?.observedApis||{}).filter(k=>pattern.test(k)).length;
   return [m.method,api.route,api.file+'#L'+m.line,count?'IN PROGRESS':'NOT TESTED'];
 }));
 await mkdir('qa',{recursive:true});
 const sections=['# Feature inventory','','Navigation and public render checks have independent outcomes. An API marked IN PROGRESS had a 2xx response during the main Chrome audit. Other API cells lack matching traces in that audit. The separate API and SQL tests in TEST_MATRIX.md can cover additional calls. Control sites require independent evidence for all states.','',
 table('Next pages',['Route','Entry','Render'],map.pages.map((p:any)=>{
   const r=lookup(audit?.pages,'route',p.route);
   return [p.route,p.file,status(r&&r.status==='loaded'&&r.http<400)];
 })),
 table('Menu destinations',['ID','Path','Target','Direct load','Click'],map.menuLeaves.map((m:any)=>{
   const d=lookup(audit?.menu,'id',m.id),c=lookup(nav?.menu,'id',m.id);
   return [m.id,m.path,m.url,status(d&&d.status==='loaded'),status(c&&c.status==='pass')];
 })),
 table('HTTP handlers',['Verb','Route','Source','Main browser sample'],methods),
 table('Workflow dispatch',['Workspace','Tab IDs','All outcomes'],Object.entries(workflowViews).map(([id,tabs])=>[id,tabs.join(', '),'NOT TESTED'])),
 table('Resource policies',['Resource','Table','Read','Write','Read and denial','Write','Scope SQL'],Object.entries(resources).map(([key,r])=>{
   const p=lookup(reads?.rows,'resource',key),s=lookup(scope?.rows,'resource',key);
   return [key,r.table,r.read,r.write||'—',status(p&&p.readGrantAllowed&&p.absentReadDenied&&p.anonymousDenied),r.write?status(p?.writeVerified):'NOT APPLICABLE',status(s?.completePaginatedApiMatchesIndependentSql)];
 })),
 table('Action forms',['Action','Permission','Field keys','Exact grant and denial'],Object.entries(actions).map(([key,a])=>{
   const p=lookup(posts?.rows,'action',key);
   return [key,a.permission,a.fields.map(f=>f.key).join(', '),status(p&&p.status==='pass'&&p.anonymousDenied&&p.absentGrantDenied)];
 })),
 table('Preset permission matrix',['Permission','System admin','Supervisor','Customer service','Support approver'],permissionCatalog.map(key=>[key,'Yes',...[supervisorPermissions,customerServicePermissions,supportApproverPermissions].map(p=>p.includes(key)?'Yes':'—')])),
 table('Native JSX control declarations',['ID','Source','Tag','Static label or type','Every state'],map.interactions.map((r:any,i:number)=>{
   const attr=r.attributes.find((a:any)=>['aria-label','type','role'].includes(a.name));
   return [i+1,r.file+'#L'+r.line,r.tag,attr?.value.slice(0,95),'NOT TESTED'];
 }))];
 await writeFile('qa/INVENTORY.md',sections.join('\n'));
 if(database)await writeFile('qa/SCHEMA.md','# Applied schema inventory\n\n'+table('Relations',['Table','Primary and unique constraints','Foreign keys','Indexes'],database.schema.map((r:any)=>[r.name,r.keys.join(' • '),r.links.join(' • '),r.indexes.join(', ')])));
 console.log({counts:map.counts,methodsSeen:methods.filter((r:any)=>r[3]==='IN PROGRESS').length,permissions:permissionCatalog.length,actions:Object.keys(actions).length,resources:Object.keys(resources).length,workflows:Object.keys(workflowViews).length,tables:database?.schema.length,links:database?.schema.flatMap((r:any)=>r.links).length});
}
main().catch(err=>{console.error(err);process.exitCode=1;});
