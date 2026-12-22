// External Turbo transport only. Application routes, authorization and SQL stay real.
// Imported exclusively by --turbo-permission-bindings-only in an owned test server.
import {appendFile} from 'node:fs/promises';
const original=globalThis.fetch;
globalThis.fetch=async(input,init)=>{
 const raw=typeof input==='string'||input instanceof URL?String(input):input.url;
 const url=new URL(raw);
 if(['localhost','127.0.0.1','[::1]'].includes(url.hostname))return original(input,init);
 if(url.origin!=='https://platform.turbo.info'||!url.pathname.startsWith('/external-api/'))throw new Error('Isolated permission transport blocks external network.');
 const path=url.pathname.slice('/external-api/'.length),log=process.env.TURBO_PERMISSION_TRANSPORT_LOG;
 if(log)await appendFile(log,JSON.stringify({path,method:init?.method||'GET'})+'\n');
 const body=JSON.parse(init?.body||'{}');
 if(path!=='get-government' && (body.authentication_key || url.searchParams.get('authentication_key'))!=='synthetic-permission-key')throw new Error('Expected the saved fixture key in the test carrier request.');
 if(path==='get-government')return Response.json({success:true,data:[{id:1,name:'Permission fixture governorate'}]});
 if(path==='get-area/1')return Response.json({success:true,data:[{id:10,name:'Permission fixture area'}]});
 if(path==='add-order')return Response.json({success:true,order_number:'990502'});
 if(path==='canceled')return Response.json({success:true,message:'Synthetic cancellation'});
 if(path==='search-order'&&['990501','990502'].includes(String(body.search_key)))return Response.json({success:true,result:[{code:String(body.search_key),status_code:3,status:'Permission fixture carrier received',captain:'Synthetic captain',captain_number1:'01011111111',captain_number2:''}]});
 return Response.json({success:false,message:'No synthetic fixture for this operation'},{status:404});
};
