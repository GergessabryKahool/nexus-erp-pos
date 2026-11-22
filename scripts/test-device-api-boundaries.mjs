import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {mkdir,readFile,writeFile} from 'node:fs/promises';

export async function testDeviceApiBoundaries({request,check,database,base,adminCookie}){
 const folder='docs/audit/phase-closure-20261025',stage=process.env.DEVICE_BOUNDARIES_STAGE==='before'?'before':'after',suffix=randomBytes(5).toString('hex'),rows=[];
 const snapshot=async id=>(await database.query('SELECT status,duration_days,expires_at FROM authorized_devices WHERE id=$1',[id])).rows[0];
 const mode=async()=>({mode:(await database.query('SELECT device_enforcement FROM app_license_state WHERE singleton=true')).rows[0].device_enforcement,audits:Number((await database.query("SELECT count(*) n FROM audit_logs WHERE action='DEVICE_ENFORCEMENT_TOGGLED'")).rows[0].n)});
 const original=(await mode()).mode;
 async function raw(body){const response=await fetch(base+'/api/admin/devices',{method:'POST',headers:{Origin:base,Cookie:adminCookie,'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(10000)});return{status:response.status,data:await response.json()};}
 try{
  for(const [label,value]of [['null',null],['boolean',true],['numeric-string','7']]){
   const fingerprint=`device-dto-${suffix}-${label}`;await request('/api/device/status',{fingerprint,deviceName:'Isolated invalid duration '+label});const id=(await database.query('SELECT id FROM authorized_devices WHERE device_fingerprint=$1',[fingerprint])).rows[0].id,before=await snapshot(id),response=await raw({action:'approve',deviceId:id,durationDays:value}),after=await snapshot(id);
   rows.push({case:'approval-duration-'+label,expectedStatus:400,actualStatus:response.status,unchanged:JSON.stringify(before)===JSON.stringify(after),beforeStatus:before.status,afterStatus:after.status,afterDurationDays:after.duration_days});
  }
  for(const [label,value]of [['null',null],['boolean',false],['unknown-string','not-a-mode'],['number',0]]){const before=await mode(),response=await raw({action:'toggle_enforcement',mode:value}),after=await mode();rows.push({case:'enforcement-mode-'+label,expectedStatus:400,actualStatus:response.status,unchanged:JSON.stringify(before)===JSON.stringify(after),beforeMode:before.mode,afterMode:after.mode,newAuditRows:after.audits-before.audits});}
  const failures=rows.filter(row=>row.actualStatus!==row.expectedStatus||!row.unchanged);
  await mkdir(folder,{recursive:true});await writeFile(`${folder}/device-api-boundaries-${stage}.json`,JSON.stringify({at:new Date().toISOString(),buildId:(await readFile('.next/BUILD_ID','utf8')).trim(),realHttpAndSql:true,ownedDatabaseOnly:true,syntheticDevicesOnly:true,probes:rows.length,failedProbes:failures.length,rows},null,2)+'\n');
  await check('device admin API rejects malformed duration and enforcement types without device, setting or audit mutation',async()=>assert.deepEqual(failures,[]));
  await check('device admin API preserves omitted-field defaults and valid explicit approval/enforcement values',async()=>{
   const fingerprint='device-dto-default-'+suffix;await request('/api/device/status',{fingerprint,deviceName:'Isolated default duration'});const id=(await database.query('SELECT id FROM authorized_devices WHERE device_fingerprint=$1',[fingerprint])).rows[0].id;await request('/api/admin/devices',{action:'approve',deviceId:id});assert.equal((await snapshot(id)).duration_days,365);await request('/api/admin/devices',{action:'approve',deviceId:id,durationDays:7});assert.equal((await snapshot(id)).duration_days,7);await request('/api/admin/devices',{action:'toggle_enforcement',mode:'off'});assert.equal((await mode()).mode,'off');await request('/api/admin/devices',{action:'toggle_enforcement'});assert.equal((await mode()).mode,'required');
  });
 }finally{await database.query('UPDATE app_license_state SET device_enforcement=$1 WHERE singleton=true',[original]);}
}
