export const reviewSources={
 TELEPHONY:{name:'تليفوني — التسجيل والرسوم',url:'https://telephony.gov.eg/',results:{REGISTERED:'مسجل / لا رسوم مستحقة حسب المصدر',FEES_DUE:'رسوم مستحقة',RESTRICTED:'قيد متعلق بالتسجيل حسب المصدر',UNKNOWN:'النتيجة غير حاسمة'}},
 GSMA:{name:'GSMA Device Check — الفقد والسرقة والحظر',url:'https://devicecheck.gsma.com/rtlapp/index',results:{NOT_LISTED:'لم يظهر بالقائمة وقت المراجعة',LOST_STOLEN:'مُبلغ عنه كمفقود أو مسروق حسب المصدر',BLOCKED:'مدرج بالحظر حسب المصدر',UNKNOWN:'النتيجة غير حاسمة'}}
} as const;
export function reviewInput(body:Record<string,unknown>,identity:Record<string,unknown>){
 const source=String(body.source||'');if(!Object.hasOwn(reviewSources,source))throw new Error('VALIDATION:اختر مصدر المراجعة.');
 const result=String(body.result||'');if(!Object.hasOwn(reviewSources[source as keyof typeof reviewSources].results,result))throw new Error('VALIDATION:النتيجة غير مناسبة لمصدر المراجعة.');
 const imei=typeof body.imei==='string'?body.imei.trim():'';
 if(!/^\d{15}$/.test(imei)||![identity.imei1,identity.imei2].includes(imei))throw new Error('VALIDATION:اختر IMEI مطابقًا للجهاز؛ افحص كل شريحة بشكل منفصل.');
 const checkedAt=typeof body.checkedAt==='string'?new Date(body.checkedAt):new Date(NaN);
 if(!Number.isFinite(checkedAt.getTime())||checkedAt.getTime()>Date.now()+300000)throw new Error('VALIDATION:أدخل تاريخ مراجعة صحيحًا لا يقع في المستقبل.');
 let feeAmount:number|null=null;
 if(source==='TELEPHONY'&&result==='FEES_DUE'){
  if(!['string','number'].includes(typeof body.feeAmount)||String(body.feeAmount).trim()==='')throw new Error('VALIDATION:أدخل الرسوم الظاهرة في المصدر.');
  feeAmount=Number(body.feeAmount);if(!Number.isFinite(feeAmount)||feeAmount<=0||feeAmount>1e7)throw new Error('VALIDATION:قيمة الرسوم غير صحيحة.');
 }
 return {source,result,imei,checkedAt:checkedAt.toISOString(),feeAmount};
}
