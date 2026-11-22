import { NextResponse } from 'next/server';
import { File as NodeFile } from 'node:buffer';
import { assertActorBranch, AuthorizationError, requireAnyPermission, requirePermission } from '@/lib/server/auth';
import { query, transaction } from '@/lib/server/db';
import { assertSameOrigin, jsonError, readJsonObject, readLimitedFormData, requiredString, requiredUuid } from '@/lib/server/http';
import { supportCategories, supportPriorities, supportNotificationSeverity, supportSlaHours, supportTicketReference, type SupportCategory, type SupportPriority } from '@/lib/domain/support';
import { canViewAllSupportTickets, hasPermission, supportPermissions } from '@/lib/server/support';
import { MAX_SUPPORT_FILE_BYTES, MAX_SUPPORT_FILES_PER_MESSAGE, MAX_SUPPORT_UPLOAD_BYTES, MAX_SUPPORT_UPLOADS_PER_HOUR, normalizeSupportAttachment } from '@/lib/server/support-files';
import { consumeRequestQuota } from '@/lib/server/request-rate-limit';

const approverPermissions = ['support.approve', 'system.admin'];
const supportViewerPermissions = ['support.view','support.manage','support.approve','support.assign','system.admin'];

export async function GET(request: Request) {
  try {
    const actor = await requireAnyPermission(...supportPermissions);
    const url = new URL(request.url);
    const requestedBranch = url.searchParams.get('branchId');
    const branchId = requestedBranch ? requiredUuid(requestedBranch, 'Branch') : actor.branchId;
    if (branchId) assertActorBranch(actor, branchId);
    const allTickets = canViewAllSupportTickets(actor);
    if (branchId && !(await query('SELECT 1 FROM branches WHERE id=$1 AND active=true', [branchId])).rowCount) {
      throw new Error('VALIDATION:Choose an active branch.');
    }
    const tickets = await query(`
      SELECT t.id,t.ticket_number::text AS "ticketNumber",t.branch_id AS "branchId",b.name AS "branchName",
        t.subject,t.category,t.priority,t.status,t.description,t.requires_approval AS "requiresApproval",
        t.created_by AS "createdBy",creator.display_name AS "creatorName",t.assigned_to AS "assignedTo",
        assignee.display_name AS "assigneeName",t.approved_by AS "approvedBy",approver.display_name AS "approverName",
        t.approval_note AS "approvalNote",t.created_at AS "createdAt",t.updated_at AS "updatedAt",
        t.due_at AS "dueAt",t.first_response_at AS "firstResponseAt",t.resolved_at AS "resolvedAt",
        (SELECT count(*)::int FROM support_ticket_messages m WHERE m.ticket_id=t.id) AS "messageCount"
      FROM support_tickets t JOIN branches b ON b.id=t.branch_id
      JOIN users creator ON creator.id=t.created_by
      LEFT JOIN users assignee ON assignee.id=t.assigned_to
      LEFT JOIN users approver ON approver.id=t.approved_by
      WHERE ($1::uuid IS NULL OR t.branch_id=$1)
        AND ($2::boolean OR t.created_by=$3)
        AND ($4::text IS NULL OR t.status=$4)
        AND ($5::text IS NULL OR t.priority=$5)
        AND ($6::text IS NULL OR t.subject ILIKE '%'||$6||'%' OR t.description ILIKE '%'||$6||'%' OR ('SR-'||lpad(t.ticket_number::text,6,'0')) ILIKE '%'||$6||'%')
        AND (NOT $7::boolean OR (t.due_at<now() AND t.status NOT IN ('RESOLVED','CLOSED','REJECTED')))
        AND (NOT $8::boolean OR (t.assigned_to IS NULL AND t.status NOT IN ('RESOLVED','CLOSED','REJECTED')))
      ORDER BY CASE WHEN t.status='PENDING_APPROVAL' THEN 0 ELSE 1 END,t.updated_at DESC
      LIMIT 200`, [branchId, allTickets, actor.id,
      url.searchParams.get('status') || null, url.searchParams.get('priority') || null,
      (url.searchParams.get('q') || '').trim().slice(0, 100) || null,
      url.searchParams.get('overdue') === '1', url.searchParams.get('unassigned') === '1']);
    const summary = await query(`SELECT t.status,count(*)::int AS count FROM support_tickets t
      WHERE ($1::uuid IS NULL OR t.branch_id=$1) AND ($2::boolean OR t.created_by=$3) GROUP BY t.status`, [branchId, allTickets, actor.id]);
    const branches = await query('SELECT id,name FROM branches WHERE active=true AND ($1::uuid IS NULL OR id=$1) ORDER BY name', [actor.branchId]);
    let agents: {id:string;displayName:string;branchId:string|null}[] = [];
    if (hasPermission(actor, 'support.assign') || hasPermission(actor, 'support.manage')) {
      const result = await query<{id:string;displayName:string;branchId:string|null}>(`SELECT DISTINCT u.id,u.display_name AS "displayName",u.branch_id AS "branchId"
        FROM users u WHERE u.active=true AND ($1::uuid IS NULL OR u.branch_id=$1 OR u.branch_id IS NULL)
          AND EXISTS (
            SELECT 1 FROM (
              SELECT p.code FROM user_roles ur JOIN role_permissions rp ON rp.role_id=ur.role_id JOIN permissions p ON p.id=rp.permission_id WHERE ur.user_id=u.id
              UNION SELECT p.code FROM user_permission_grants g JOIN permissions p ON p.id=g.permission_id WHERE g.user_id=u.id AND g.revoked_at IS NULL AND g.starts_at<=now() AND g.expires_at>now()
            ) effective WHERE effective.code=ANY($2::text[])
          ) ORDER BY u.display_name LIMIT 200`, [branchId, supportViewerPermissions]);
      agents = result.rows;
    }
    const overdue = await query(`SELECT count(*)::int AS count FROM support_tickets t
      WHERE ($1::uuid IS NULL OR t.branch_id=$1) AND ($2::boolean OR t.created_by=$3)
        AND t.status NOT IN ('RESOLVED','CLOSED','REJECTED') AND t.due_at<now()`, [branchId, allTickets, actor.id]);
    return NextResponse.json({ tickets: tickets.rows, summary: summary.rows, branches: branches.rows, agents, branchId, allTickets, overdueCount: overdue.rows[0]?.count || 0 });
  } catch (error) { return jsonError(error); }
}

export async function POST(request: Request) {
  try {
    const actor = await requirePermission('support.create');
    assertSameOrigin(request);
    const contentType=request.headers.get('content-type')?.split(';',1)[0].trim().toLowerCase();
    if(contentType==='multipart/form-data'){
      const quota=await consumeRequestQuota('support.upload',actor.id,MAX_SUPPORT_UPLOADS_PER_HOUR,60*60_000);
      if(!quota.allowed)return NextResponse.json({error:'تم الوصول إلى حد رفع المرفقات مؤقتًا. حاول مرة أخرى بعد ساعة.'},{status:429,headers:{'Retry-After':'3600','Cache-Control':'no-store'}});
    }
    let body:Record<string,any>;
    const files:{name:string;contentType:string;bytes:Uint8Array;sha256:string}[]=[];
    if(contentType==='multipart/form-data'){
      const form=await readLimitedFormData(request,MAX_SUPPORT_UPLOAD_BYTES);
      const allowedFields=new Set(['subject','description','category','priority','branchId','requiresApproval','assignedTo','files']);
      if(Array.from(form.keys()).some(key=>!allowedFields.has(key)))throw new Error('VALIDATION:Upload contains unexpected fields.');
      body={};
      for(const key of allowedFields){
        const entries=form.getAll(key);
        if(key==='files'){
          if(entries.length>MAX_SUPPORT_FILES_PER_MESSAGE)throw new Error('VALIDATION:Attach no more than three files to one complaint.');
          let totalFileBytes=0;
          for(const entry of entries){
            if(typeof entry==='string'||!(entry instanceof NodeFile))throw new Error('VALIDATION:Every attachment must be a file.');
            if(entry.size<1||entry.size>MAX_SUPPORT_FILE_BYTES)throw new Error('VALIDATION:Each attachment must be smaller than 5 MB.');
            totalFileBytes+=entry.size;
            if(totalFileBytes>MAX_SUPPORT_UPLOAD_BYTES-64*1024)throw new Error('VALIDATION:Attachments exceed the combined size limit.');
            files.push(await normalizeSupportAttachment(entry.name,entry.type,new Uint8Array(await entry.arrayBuffer())));
          }
          continue;
        }
        if(entries.length>1)throw new Error('VALIDATION:Upload contains repeated form fields.');
        const value=entries[0];
        if(value!==undefined){if(typeof value!=='string')throw new Error('VALIDATION:Text fields must contain text.');body[key]=value;}
      }
      if(body.requiresApproval!==undefined){
        if(body.requiresApproval!=='true'&&body.requiresApproval!=='false')throw new Error('VALIDATION:Approval must be enabled or disabled.');
        body.requiresApproval=body.requiresApproval==='true';
      }
      if(body.assignedTo==='')body.assignedTo=null;
    }else body=await readJsonObject(request);
    const subject = requiredString(body.subject, 'Subject');
    const description = requiredString(body.description, 'Description');
    if (subject.length < 3 || subject.length > 160) throw new Error('VALIDATION:Subject must be 3–160 characters.');
    if (description.length < 10 || description.length > 4000) throw new Error('VALIDATION:Description must be 10–4,000 characters.');
    const category = body.category as SupportCategory;
    const priority = body.priority as SupportPriority;
    if (!supportCategories.includes(category)) throw new Error('VALIDATION:Choose a valid ticket category.');
    if (!supportPriorities.includes(priority)) throw new Error('VALIDATION:Choose a valid ticket priority.');
    if (body.requiresApproval !== undefined && typeof body.requiresApproval !== 'boolean') throw new Error('VALIDATION:Approval must be enabled or disabled.');
    const branchId = actor.branchId || requiredUuid(body.branchId, 'Branch');
    assertActorBranch(actor, branchId);
    const requiresApproval = body.requiresApproval === true;
    let assignedTo: string | null = null;
    if (body.assignedTo) {
      if (!hasPermission(actor, 'support.assign') && !hasPermission(actor, 'support.manage')) throw new AuthorizationError('You do not have permission to assign tickets.');
      assignedTo = requiredUuid(body.assignedTo, 'Assignee');
    }
    const initialStatus = requiresApproval ? 'PENDING_APPROVAL' : 'OPEN';
    const created = await transaction(async client => {
      if (!(await client.query('SELECT 1 FROM branches WHERE id=$1 AND active=true', [branchId])).rowCount) throw new Error('VALIDATION:Choose an active branch.');
      if (assignedTo) {
        const eligible = await client.query(`SELECT 1 FROM users u WHERE u.id=$1 AND u.active=true AND (u.branch_id=$2 OR u.branch_id IS NULL)
          AND EXISTS (SELECT 1 FROM (
            SELECT p.code FROM user_roles ur JOIN role_permissions rp ON rp.role_id=ur.role_id JOIN permissions p ON p.id=rp.permission_id WHERE ur.user_id=u.id
            UNION SELECT p.code FROM user_permission_grants g JOIN permissions p ON p.id=g.permission_id WHERE g.user_id=u.id AND g.revoked_at IS NULL AND g.starts_at<=now() AND g.expires_at>now()
          ) effective WHERE effective.code=ANY($3::text[]))`, [assignedTo, branchId, supportViewerPermissions]);
        if (!eligible.rowCount) throw new Error('VALIDATION:Choose an active support user from this branch.');
      }
      const ticket = (await client.query(`INSERT INTO support_tickets(branch_id,subject,category,priority,status,description,requires_approval,created_by,assigned_to,due_at)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,now()+($10::int * interval '1 hour'))
        RETURNING id,ticket_number::text AS "ticketNumber",branch_id AS "branchId",subject,category,priority,status,description,
          requires_approval AS "requiresApproval",created_by AS "createdBy",assigned_to AS "assignedTo",created_at AS "createdAt",updated_at AS "updatedAt",
          due_at AS "dueAt",first_response_at AS "firstResponseAt",resolved_at AS "resolvedAt"`,
      [branchId, subject, category, priority, initialStatus, description, requiresApproval, actor.id, assignedTo, supportSlaHours(priority)])).rows[0];
      const message=(await client.query(`INSERT INTO support_ticket_messages(ticket_id,author_id,message) VALUES($1,$2,$3) RETURNING id`, [ticket.id, actor.id, description])).rows[0];
      for(const file of files)await client.query(`INSERT INTO support_ticket_attachments(ticket_id,message_id,original_name,content_type,file_size,sha256,file_data,created_by)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8)`,[ticket.id,message.id,file.name,file.contentType,file.bytes.length,file.sha256,Buffer.from(file.bytes),actor.id]);
      await client.query(`INSERT INTO support_ticket_events(ticket_id,actor_id,event_type,next_value) VALUES($1,$2,'CREATED',$3)`, [ticket.id, actor.id, initialStatus]);
      if (assignedTo) await client.query(`INSERT INTO support_ticket_events(ticket_id,actor_id,event_type,next_value) VALUES($1,$2,'ASSIGNED',$3)`, [ticket.id, actor.id, assignedTo]);
      await client.query(`INSERT INTO audit_logs(user_id,action,entity_type,entity_id,after_data) VALUES($1,'SUPPORT_TICKET_CREATED','support_ticket',$2,$3)`, [actor.id, ticket.id, JSON.stringify({ ticketNumber: ticket.ticketNumber, branchId, priority, status: initialStatus, assignedTo, attachmentCount:files.length })]);

      const severity = requiresApproval ? 'WARNING' : supportNotificationSeverity(priority);
      const reference = supportTicketReference(ticket.ticketNumber);
      const title = requiresApproval ? `اعتماد مطلوب: ${reference}` : `تذكرة دعم جديدة: ${reference}`;
      const notificationBody = `${subject} — ${priorityLabel(priority)}`;
      if (assignedTo) await client.query(`INSERT INTO notifications(user_id,severity,title,body,entity_type,entity_id) VALUES($1,$2,$3,$4,'support_ticket',$5)`, [assignedTo, severity, title, notificationBody, ticket.id]);
      const recipients = requiresApproval ? approverPermissions : supportViewerPermissions;
      await client.query(`INSERT INTO notifications(user_id,severity,title,body,entity_type,entity_id)
        SELECT DISTINCT u.id,$4,$5,$6,'support_ticket',$7::uuid FROM users u
        WHERE u.active=true AND (u.branch_id=$1 OR u.branch_id IS NULL) AND u.id<>$2 AND u.id IS DISTINCT FROM $3
          AND EXISTS (SELECT 1 FROM (
            SELECT p.code FROM user_roles ur JOIN role_permissions rp ON rp.role_id=ur.role_id JOIN permissions p ON p.id=rp.permission_id WHERE ur.user_id=u.id
            UNION SELECT p.code FROM user_permission_grants g JOIN permissions p ON p.id=g.permission_id WHERE g.user_id=u.id AND g.revoked_at IS NULL AND g.starts_at<=now() AND g.expires_at>now()
          ) effective WHERE effective.code=ANY($8::text[]))`, [branchId, actor.id, assignedTo, severity, title, notificationBody, ticket.id, recipients]);
      return ticket;
    });
    return NextResponse.json({ ticket: { ...created, reference: supportTicketReference(created.ticketNumber) } }, { status: 201 });
  } catch (error) { return jsonError(error); }
}

function priorityLabel(priority: SupportPriority) {
  return ({ NORMAL: 'عادية', IMPORTANT: 'مهمة', URGENT: 'عاجلة', CRITICAL: 'حرجة' } as const)[priority];
}
