import {appendFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const url=new URL(process.env.DATABASE_URL||'postgres://invalid/invalid'),port=Number(process.env.BROWSER_AUDIT_PORT);
if(process.env.TEST_CAMPAIGN_BROWSER_TRANSPORT!=='1'||!['localhost','127.0.0.1','[::1]'].includes(url.hostname)||!/^nexus_browser_\d{13}_[a-f0-9]{12}$/.test(url.pathname.slice(1))||!Number.isInteger(port)||port<1024||port>65535)throw new Error('Campaign transport requires an owned local browser database/listener.');
const allowed=new Set(['campaign-okay@example.test','campaign-fail@example.test','campaign-skip@example.test','campaign-foreign@example.test']);
const original=globalThis.fetch,attempts=new Map();
globalThis.fetch=async(input,init)=>{
 const target=new URL(typeof input==='string'||input instanceof URL?String(input):input.url);
 if(['localhost','127.0.0.1','[::1]'].includes(target.hostname)){
  if(target.protocol!=='http:'||target.port!==String(port))throw new Error('Campaign transport refuses another listener.');
  return original(input,init);
 }
 if(target.href!=='https://api.resend.com/emails'||init?.method!=='POST')throw new Error('Campaign fixture blocks external fetches.');
 const body=JSON.parse(init.body||'{}'),key=new Headers(init.headers).get('Idempotency-Key');
 if(!Array.isArray(body.to)||body.to.length!==1||!allowed.has(body.to[0])||body.from!=='fixture@example.test'||!/^campaign\/[a-f0-9-]{36}$/.test(key||''))throw new Error('Unexpected campaign recipient, sender or operation key.');
 const attempt=(attempts.get(key)||0)+1;attempts.set(key,attempt);const failed=body.subject==='FORCE_FIRST_FAILURE'&&attempt===1;
 await appendFile(process.env.CAMPAIGN_BROWSER_TRANSPORT_LOG,JSON.stringify({operation:'synthetic-resend-campaign',recipient:body.to[0],idempotencyKey:key,attempt,status:failed?503:200,hasUnsubscribeHeader:typeof body.headers?.['List-Unsubscribe']==='string',personalized:body.text.includes('عميل'),rawPayloadRetained:false})+'\n');
 return failed?Response.json({message:'Synthetic provider failure'},{status:503}):Response.json({id:'synthetic-'+createHash('sha256').update(key).digest('hex').slice(0,20)});
};
