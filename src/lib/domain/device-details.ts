export type ProductAttribute = { name: string; value: string };
export type DeviceDetails = {
 type: 'GENERAL'|'PHONE'|'DEVICE'; condition: 'NEW'|'USED'; serial: string; imei1: string; imei2: string;
 brand: string; model: string; color: string; storageGb: number|null; ramGb: number|null;
 batteryHealth: number|null; warrantyMonths: number|null; accessories: string; attributes: ProductAttribute[];
};
export function deviceDetails(input: unknown): DeviceDetails {
 if(!input || typeof input!=='object' || Array.isArray(input)) throw new Error('VALIDATION:Invalid device details.');
 const row=input as Record<string,unknown>;
 const text=(key:string,max=100)=>{const value=row[key]??'';if(typeof value!=='string'||value.length>max)throw new Error(`VALIDATION:Invalid ${key}.`);return value.trim();};
 const number=(key:string,max:number)=>{const value=row[key];if(value==null||value==='')return null;const n=Number(value);if(!['string','number'].includes(typeof value)||!Number.isInteger(n)||n<0||n>max)throw new Error(`VALIDATION:Invalid ${key}.`);return n;};
 const type=text('type')||'GENERAL',condition=text('condition')||'NEW';
 if(!['GENERAL','PHONE','DEVICE'].includes(type)||!['NEW','USED'].includes(condition))throw new Error('VALIDATION:Invalid device type or condition.');
 const rawAttributes=row.attributes??[];
 if(!Array.isArray(rawAttributes)||rawAttributes.length>20)throw new Error('VALIDATION:Enter no more than 20 additional product specifications.');
 const seen=new Set<string>();
 const attributes=rawAttributes.map((item,index)=>{
  if(!item||typeof item!=='object'||Array.isArray(item))throw new Error(`VALIDATION:Invalid product specification ${index+1}.`);
  const attribute=item as Record<string,unknown>,name=attribute.name,value=attribute.value;
  if(typeof name!=='string'||typeof value!=='string'||name.length>60||value.length>200)throw new Error(`VALIDATION:Invalid product specification ${index+1}.`);
  const cleanName=name.trim(),cleanValue=value.trim();
  if(!cleanName&&!cleanValue)return null;
  if(!cleanName||!cleanValue)throw new Error(`VALIDATION:Both the name and value are required for specification ${index+1}.`);
  const normalized=cleanName.toLowerCase();
  if(seen.has(normalized))throw new Error('VALIDATION:Product specification names must be unique.');
  seen.add(normalized);
  return {name:cleanName,value:cleanValue};
 }).filter((item):item is ProductAttribute=>item!==null);
 const serial=text('serial').toUpperCase(),imei1=text('imei1',15),imei2=text('imei2',15);
 if([imei1,imei2].some(value=>value&&!/^\d{15}$/.test(value)))throw new Error('VALIDATION:IMEI must contain exactly 15 digits.');
 if(imei2&&!imei1)throw new Error('VALIDATION:Enter IMEI 1 before IMEI 2.');
 if(imei1&&imei1===imei2)throw new Error('VALIDATION:IMEI 1 and IMEI 2 must be different.');
 return {type:type as DeviceDetails['type'],condition:condition as DeviceDetails['condition'],serial,imei1,imei2,brand:text('brand'),model:text('model'),color:text('color'),storageGb:number('storageGb',32768),ramGb:number('ramGb',1024),batteryHealth:number('batteryHealth',100),warrantyMonths:number('warrantyMonths',120),accessories:text('accessories',1000),attributes};
}
export function deviceIdentifiers(details: Partial<DeviceDetails>) {
 return [["SERIAL",details.serial],["IMEI",details.imei1],["IMEI",details.imei2]].filter((pair):pair is [string,string]=>Boolean(pair[1]));
}
