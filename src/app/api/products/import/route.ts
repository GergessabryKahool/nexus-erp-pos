import { readJsonObject } from '@/lib/server/http';
import { NextResponse } from 'next/server';
import { assertActorBranch, requirePermission } from '@/lib/server/auth';
import { query } from '@/lib/server/db';
import { assertSameOrigin, jsonError, requiredUuid } from '@/lib/server/http';
import { parseCsvRecords } from '@/lib/domain/csv';
import { saveProduct } from '@/lib/domain/products';
import { importQuotaResponse } from '@/lib/server/import-quota';
import { strictFields } from '@/lib/domain/request-validation';

export async function POST(request:Request){
  try{
    const actor=await requirePermission('products.create');assertSameOrigin(request);
    const limited=await importQuotaResponse(actor.id,'products');if(limited)return limited;
    const body=await readJsonObject(request);strictFields(body,['branchId','csv']);
    const branchId=requiredUuid(body.branchId,'Branch');assertActorBranch(actor,branchId);
    if(typeof body.csv!=='string'||Buffer.byteLength(body.csv,'utf8')>2*1024*1024)throw new Error('VALIDATION:CSV must be at most 2 MB.');
    const records=parseCsvRecords(body.csv,{maxRecords:501,maxColumns:8,maxFieldLength:1000});const header=records.shift()?.map(value=>value.toLowerCase());
    const required=['sku','name','unit_code','price'];if(!header||new Set(header).size!==header.length||required.some(value=>!header.includes(value)))throw new Error('VALIDATION:CSV requires unique sku,name,unit_code,price columns.');
    if(header.some(key=>!['sku','name','unit_code','price','cost','tax_rate','min_stock','reorder_level'].includes(key)))throw new Error('VALIDATION:Unknown product CSV column.');
    if(!records.length||records.length>500)throw new Error('VALIDATION:CSV must contain 1–500 products.');
    const units=(await query('SELECT id,code FROM units WHERE active')).rows;
    const results=[];
    for(let index=0;index<records.length;index++){
      const values=records[index];const row=Object.fromEntries(header.map((key,i)=>[key,values[i]||'']));
      try{
        if(values.length!==header.length)throw new Error('VALIDATION:Column count does not match the header.');
        const unit=units.find(unit=>unit.code.toLowerCase()===row.unit_code.toLowerCase());if(!unit)throw new Error('VALIDATION:Unknown unit code.');
        const product=await saveProduct({sku:row.sku,name:row.name,inventoryUnitId:unit.id,salesUnitId:unit.id,branchId,price:row.price,cost:row.cost||undefined,taxRate:row.tax_rate||undefined,minStock:row.min_stock||undefined,reorderLevel:row.reorder_level||undefined},actor);
        results.push({row:index+2,sku:row.sku,success:true,id:product.id});
      }catch(error){results.push({row:index+2,sku:row.sku,success:false,error:error instanceof Error&&error.message.startsWith('VALIDATION:')?error.message.slice(11):(error as {code?:string})?.code==='23505'?'SKU already exists.':'Could not import this product.'});}
    }
    return NextResponse.json({results},{status:results.some(row=>!row.success)?207:201});
  }catch(error){return jsonError(error);}
}
