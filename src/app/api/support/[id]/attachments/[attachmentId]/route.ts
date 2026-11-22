import { NextResponse } from 'next/server';
import { requireAnyPermission } from '@/lib/server/auth';
import { query } from '@/lib/server/db';
import { jsonError, requiredUuid } from '@/lib/server/http';
import { assertCanViewSupportTicket, supportPermissions } from '@/lib/server/support';

export const runtime = 'nodejs';
type RouteContext = { params: Promise<{ id:string; attachmentId:string }> };

export async function GET(request: Request, context: RouteContext) {
  try {
    const actor=await requireAnyPermission(...supportPermissions);
    const {id:rawTicketId,attachmentId:rawAttachmentId}=await context.params;
    const ticketId=requiredUuid(rawTicketId,'Ticket');
    const attachmentId=requiredUuid(rawAttachmentId,'Attachment');
    const result=await query<{branchId:string;createdBy:string;fileName:string;contentType:string;size:number;sha256:string;fileData:Buffer}>(
      `SELECT t.branch_id AS "branchId",t.created_by AS "createdBy",a.original_name AS "fileName",a.content_type AS "contentType",a.file_size AS size,a.sha256,a.file_data AS "fileData"
       FROM support_ticket_attachments a JOIN support_tickets t ON t.id=a.ticket_id
       WHERE a.id=$1 AND a.ticket_id=$2`,[attachmentId,ticketId]);
    const file=result.rows[0];
    if(!file)return NextResponse.json({error:'Attachment was not found.'},{status:404});
    assertCanViewSupportTicket(actor,{branchId:file.branchId,createdBy:file.createdBy});
    const url=new URL(request.url);
    const inline=url.searchParams.get('inline')==='1'&&file.contentType.startsWith('image/');
    const asciiName=file.fileName.replace(/[^\x20-\x7E]/g,'_').replace(/["\\]/g,'_');
    const encodedName=encodeURIComponent(file.fileName).replace(/[!'()*]/g,char=>`%${char.charCodeAt(0).toString(16).toUpperCase()}`);
    return new NextResponse(new Uint8Array(file.fileData),{headers:{
      'Content-Type':file.contentType,
      'Content-Length':String(file.size),
      'Content-Disposition':`${inline?'inline':'attachment'}; filename="${asciiName}"; filename*=UTF-8''${encodedName}`,
      'X-Content-Type-Options':'nosniff',
      'X-Frame-Options':'DENY',
      'Referrer-Policy':'no-referrer',
      'Cross-Origin-Resource-Policy':'same-origin',
      'Content-Security-Policy':"default-src 'none'; sandbox",
      'Cache-Control':'private, no-store, max-age=0',
    }});
  } catch(error){return jsonError(error);}
}
