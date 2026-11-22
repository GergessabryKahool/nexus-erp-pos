// Only the external carrier transport is synthetic; application API/auth/SQL are real.
import { appendFile } from 'node:fs/promises';
const database=new URL(process.env.DATABASE_URL||'postgres://invalid/invalid').pathname.slice(1);
if(process.env.TEST_TURBO_BROWSER_TRANSPORT!=='1'||!/^nexus_browser_\d{13}_[a-f0-9]{12}$/.test(database))throw new Error('Turbo browser transport requires an owned fixture.');
const port=Number(process.env.BROWSER_AUDIT_PORT);
if(!Number.isInteger(port)||port<1024||port>65535)throw new Error('Turbo browser transport requires an explicit owned listener.');
const original=globalThis.fetch;
globalThis.fetch=async(input,init)=>{
 const url=new URL(typeof input==='string'||input instanceof URL?String(input):input.url);
 if(['localhost','127.0.0.1','[::1]'].includes(url.hostname)){
  if(url.protocol!=='http:'||url.port!==String(port))throw new Error('Turbo browser transport refuses another local listener.');
  return original(input,init);
 }
 if(url.origin!=='https://platform.turbo.info'||!url.pathname.startsWith('/external-api/'))throw new Error('Turbo browser fixture blocks external fetches.');
 const operation=url.pathname.slice('/external-api/'.length),body=JSON.parse(init?.body||'{}');
 const allowed=['get-government','get-area/1','add-order','search-order','canceled'];
 if(!allowed.includes(operation))throw new Error('No synthetic Turbo operation configured.');
 const {authentication_key,main_client_code,...payload}=body;
 await appendFile(process.env.TURBO_BROWSER_TRANSPORT_LOG,JSON.stringify({operation,method:init?.method||'GET',payload,syntheticOnly:true})+'\n');
 if(operation==='get-government')return Response.json({success:true,data:[{id:1,name:'محافظة الاختبار'}]});
 if(operation==='get-area/1')return Response.json({success:true,data:[{id:10,name:'حي الاختبار'}]});
 if(operation==='add-order')return payload.notes==='FORCE_PROVIDER_FAILURE'?Response.json({success:false},{status:503}):Response.json({success:true,order_number:'990702'});
 if(operation==='canceled')return Response.json({success:true,message:'Synthetic cancellation'});
 if(operation==='search-order'&&['990701','990702'].includes(String(body.search_key)))return Response.json({success:true,result:[{code:String(body.search_key),status_code:3,status:'حالة مزود اختبار فقط',captain:'مندوب وهمي',captain_number1:'01011111111',captain_number2:'01011111112'}]});
 return Response.json({success:false,message:'Synthetic unknown waybill'},{status:404});
};
