export const onlineImportColumns=['platform','order_id','branch_code','warehouse_code','customer_name','phone','address','delivery_mode','sku','quantity','shipping_total','notes'];
type Lookups={branches:{id:string;code:string}[];warehouses:{id:string;code:string;branch_id:string}[];products:{id:string;sku:string}[]};
export function parseOnlineOrderRows(records:string[][],lookups:Lookups){
  if(records.length<2||records.length>501)throw new Error('الملف يحتاج عناوين ومن 1 إلى 500 بند.');
  const header=records[0].map(value=>value.trim().toLowerCase());
  if(new Set(header).size!==header.length||onlineImportColumns.some(column=>!header.includes(column)))throw new Error('استخدم عناوين القالب دون حذف أو تكرار أعمدة.');
  const orders=new Map<string,{platform:string;externalReference:string;warehouseId:string;customerName:string;customerPhone:string;address:string;deliveryMode:string;shippingTotal:number;notes:string;items:{productId:string;quantity:number}[]}>();
  for(const [index,row] of records.slice(1).entries()){
    const get=(column:string)=>String(row[header.indexOf(column)]??'').trim();
    const branch=lookups.branches.find(value=>value.code===get('branch_code'));
    const warehouse=lookups.warehouses.find(value=>value.code===get('warehouse_code')&&value.branch_id===branch?.id);
    const product=lookups.products.find(value=>value.sku.toLowerCase()===get('sku').toLowerCase());
    const quantity=Number(get('quantity')),shippingTotal=Number(get('shipping_total')||0);
    if(!warehouse||!product||!get('platform')||!get('order_id')||!get('customer_name')||!get('phone')||!get('quantity')||!Number.isFinite(quantity)||quantity<=0||!Number.isFinite(shippingTotal)||shippingTotal<0)throw new Error(`السطر ${index+2}: راجع كود الفرع والمخزن والصنف وبيانات العميل والكميات.`);
    const deliveryMode=get('delivery_mode').toUpperCase();if(!['DELIVERY','PICKUP'].includes(deliveryMode))throw new Error(`السطر ${index+2}: طريقة الاستلام DELIVERY أو PICKUP.`);
    if(deliveryMode==='DELIVERY'&&!get('address'))throw new Error(`السطر ${index+2}: عنوان التوصيل مطلوب.`);
    const data={platform:get('platform'),externalReference:get('order_id'),warehouseId:warehouse.id,customerName:get('customer_name'),customerPhone:get('phone'),address:get('address'),deliveryMode,shippingTotal,notes:get('notes')};
    const key=data.platform.toLowerCase()+'\0'+data.externalReference.toLowerCase(),existing=orders.get(key);
    if(existing){const {items,...metadata}=existing;if(JSON.stringify(metadata)!==JSON.stringify(data))throw new Error(`السطر ${index+2}: بيانات الطلب مختلفة بين البنود.`);if(items.some(item=>item.productId===product.id))throw new Error(`السطر ${index+2}: الصنف مكرر في الطلب.`);items.push({productId:product.id,quantity});}
    else orders.set(key,{...data,items:[{productId:product.id,quantity}]});
  }
  if(orders.size>100)throw new Error('الحد الأقصى 100 طلب في الملف.');
  return [...orders.values()];
}
