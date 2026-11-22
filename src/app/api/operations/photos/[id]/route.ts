import { requireActor,assertActorBranch } from '@/lib/server/auth';
import { query } from '@/lib/server/db';
import { requiredUuid,jsonError } from '@/lib/server/http';
import { operationAccess } from '@/lib/domain/operations';
export async function GET(_request:Request,context:{params:Promise<{id:string}>}){try{
 const actor=await requireActor();operationAccess(actor,'devices.inspect');const {id}=await context.params;
 const row=(await query('SELECT p.image,p.mime,i.branch_id FROM device_inspection_photos p JOIN device_inspections i ON i.id=p.inspection_id WHERE p.id=$1',[requiredUuid(id,'الصورة')])).rows[0];if(!row)return new Response(null,{status:404});assertActorBranch(actor,row.branch_id);
 return new Response(new Uint8Array(row.image),{headers:{'Content-Type':row.mime,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
}catch(error){return jsonError(error);}}
