export function rounded(value:number){return Number(value.toFixed(4));}
export function allocateDiscount(gross:number[],requested:number){
 const subtotal=rounded(gross.reduce((sum,value)=>sum+rounded(value),0));const total=rounded(Math.max(0,Math.min(subtotal,requested)));
 if(!subtotal||!total)return gross.map(()=>0);
 const units=Math.round(total*10000);if(!Number.isSafeInteger(units))throw new Error('VALIDATION:Ticket value exceeds the supported precision.');
 const shares=gross.map((value,index)=>{const exact=rounded(value)/subtotal*units;return{index,units:Math.floor(exact),remainder:exact-Math.floor(exact)};});
 let remainder=units-shares.reduce((sum,row)=>sum+row.units,0);
 for(const row of [...shares].sort((a,b)=>b.remainder-a.remainder||a.index-b.index)){if(remainder<=0)break;row.units++;remainder--;}
 return shares.map(row=>row.units/10000);
}
export function calculateTicket(items:{price:number;qty:number;taxRate?:number}[],discount:number,tip=0){
 const gross=items.map(item=>rounded(item.price*item.qty));const discounts=allocateDiscount(gross,discount);
 const lines=items.map((item,index)=>{const tax=rounded((gross[index]-discounts[index])*Number(item.taxRate||0)/100);return{gross:gross[index],discount:discounts[index],tax,total:rounded(gross[index]-discounts[index]+tax)};});
 return{lines,subtotal:rounded(gross.reduce((sum,value)=>sum+value,0)),discount:rounded(discounts.reduce((sum,value)=>sum+value,0)),tax:rounded(lines.reduce((sum,line)=>sum+line.tax,0)),total:rounded(lines.reduce((sum,line)=>sum+line.total,0)+rounded(tip))};
}
export function repriceCart<T extends {id:string|number;sku:string;price:number;taxRate?:number}>(items:T[],products:{id:string;sku:string;name:string;price:number;taxRate:number;hasPrice:boolean;salesUnitName:string;bundleEnabled?:boolean;bundleComponents?:Array<{productId:string;name:string;sku:string;quantity:number;unitName:string;requiresDeviceScan:boolean}>}[]):T[]{
 return items.map(item=>{const product=products.find(product=>product.sku===item.sku);if(!product?.hasPrice)throw new Error('Product is no longer available: '+item.sku);return{...item,id:product.id,ar:product.name,en:product.name,price:Number(product.price),taxRate:Number(product.taxRate),serverUnitName:product.salesUnitName,bundleEnabled:Boolean(product.bundleEnabled),bundleComponents:product.bundleComponents,bundleRequiresDeviceScan:Boolean(product.bundleComponents?.some(component=>component.requiresDeviceScan))};});
}
