import { readJsonObject } from '@/lib/server/http';
import { NextResponse } from 'next/server';
import { requireActor, AuthorizationError } from '@/lib/server/auth';
import { assertSameOrigin,jsonError } from '@/lib/server/http';
import { inputRecord,onlineAccess,saveOnlineOrder } from '@/lib/domain/online';
import { importQuotaResponse } from '@/lib/server/import-quota';
import { strictFields } from '@/lib/domain/request-validation';
import { flushCustomerMessages } from '@/lib/server/customer-messages';
export async function POST(request:Request){
  try{
    const actor=await requireActor();onlineAccess(actor,'online.import');assertSameOrigin(request);
    const limited=await importQuotaResponse(actor.id,'online');if(limited)return limited;
    const body=inputRecord(await readJsonObject(request));
    strictFields(body,['orders']);
    if(!Array.isArray(body.orders)||!body.orders.length||body.orders.length>100)throw new Error('VALIDATION:استيراد من 1 إلى 100 طلب في المرة.');
    if(body.orders.reduce((sum:number,order:unknown)=>sum+(Array.isArray(inputRecord(order).items)?inputRecord(order).items.length:0),0)>500)throw new Error('VALIDATION:الحد الأقصى 500 بند.');
    const results=[];
    for(const [index,order] of body.orders.entries()){
      try{if(!order.externalReference)throw new Error('VALIDATION:الاستيراد يحتاج رقمًا خارجيًا فريدًا لكل طلب.');const saved=await saveOnlineOrder(order,actor,undefined,true);results.push({index,externalReference:order.externalReference,success:true,...saved});}
      catch(error){const message=error instanceof AuthorizationError?error.message:error instanceof Error&&error.message.startsWith('VALIDATION:')?error.message.slice(11):(error as {code?:string})?.code==='23505'?'رقم الطلب موجود بالفعل.':'تعذر حفظ الطلب.';results.push({index,externalReference:order?.externalReference,success:false,error:message});}
    }
    if(results.some(row=>row.success))await flushCustomerMessages(20);
    return NextResponse.json({results,imported:results.filter(row=>row.success).length,failed:results.filter(row=>!row.success).length},{status:results.some(row=>!row.success)?207:201});
  }catch(error){return jsonError(error);}
}
