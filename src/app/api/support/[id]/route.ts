import { NextResponse } from 'next/server';
import { File as NodeFile } from 'node:buffer';
import { AuthorizationError, requireAnyPermission } from '@/lib/server/auth';
import { query, transaction } from '@/lib/server/db';
import { assertSameOrigin, jsonError, readJsonObject, readLimitedFormData, requiredString, requiredUuid } from '@/lib/server/http';
import { canApproveSupportTicket, canTransitionSupportStatus, supportNotificationSeverity, supportPriorities, supportSlaHours, supportStatuses, supportTicketReference, type SupportPriority, type SupportStatus } from '@/lib/domain/support';
import { assertCanViewSupportTicket, canViewAllSupportTickets, hasPermission, supportPermissions } from '@/lib/server/support';
import { MAX_SUPPORT_FILE_BYTES, MAX_SUPPORT_FILES_PER_MESSAGE, MAX_SUPPORT_UPLOAD_BYTES, MAX_SUPPORT_UPLOADS_PER_HOUR, normalizeSupportAttachment } from '@/lib/server/support-files';
import { consumeRequestQuota } from '@/lib/server/request-rate-limit';

export const runtime = 'nodejs';

type TicketRow = { id:string; ticketNumber:string; branchId:string; subject:string; priority:SupportPriority; status:SupportStatus; createdBy:string; assignedTo:string|null; description:string };
type RouteContext = { params: Promise<{ id: string }> };

async function visibleTicket(id: string, actor: Awaited<ReturnType<typeof requireAnyPermission>>) {
  const result = await query<TicketRow>(`SELECT id,ticket_number::text AS "ticketNumber",branch_id AS "branchId",subject,priority,status,created_by AS "createdBy",assigned_to AS "assignedTo",description
    FROM support_tickets WHERE id=$1`, [id]);
  const ticket = result.rows[0];
  if (!ticket) throw new Error('VALIDATION:Ticket was not found.');
  assertCanViewSupportTicket(actor, ticket);
  return ticket;
}

export async function GET(_request: Request, context: RouteContext) {
  try {
    const actor = await requireAnyPermission(...supportPermissions);
    const { id: ticketId } = await context.params;
    const id = requiredUuid(ticketId, 'Ticket');
    const ticket = await visibleTicket(id, actor);
    const result = await query(`SELECT t.id,t.ticket_number::text AS "ticketNumber",t.branch_id AS "branchId",b.name AS "branchName",
      t.subject,t.category,t.priority,t.status,t.description,t.requires_approval AS "requiresApproval",
      t.created_by AS "createdBy",creator.display_name AS "creatorName",t.assigned_to AS "assignedTo",assignee.display_name AS "assigneeName",
      t.approved_by AS "approvedBy",approver.display_name AS "approverName",t.approval_note AS "approvalNote",t.created_at AS "createdAt",t.updated_at AS "updatedAt",
      t.due_at AS "dueAt",t.first_response_at AS "firstResponseAt",t.resolved_at AS "resolvedAt"
      FROM support_tickets t JOIN branches b ON b.id=t.branch_id JOIN users creator ON creator.id=t.created_by
      LEFT JOIN users assignee ON assignee.id=t.assigned_to LEFT JOIN users approver ON approver.id=t.approved_by WHERE t.id=$1`, [id]);
    const messages = await query(`SELECT m.id,m.message,m.message_type AS "messageType",m.created_at AS "createdAt",m.author_id AS "authorId",COALESCE(u.display_name,'النظام') AS "authorName",
      COALESCE((SELECT jsonb_agg(jsonb_build_object('id',a.id,'fileName',a.original_name,'contentType',a.content_type,'size',a.file_size) ORDER BY a.created_at,a.id)
        FROM support_ticket_attachments a WHERE a.message_id=m.id),'[]'::jsonb) AS attachments
      FROM support_ticket_messages m LEFT JOIN users u ON u.id=m.author_id WHERE m.ticket_id=$1 ORDER BY m.created_at,m.id`, [id]);
    const events = await query(`SELECT e.id,e.event_type AS "eventType",e.previous_value AS "previousValue",e.next_value AS "nextValue",e.note,e.created_at AS "createdAt",e.actor_id AS "actorId",COALESCE(u.display_name,'النظام') AS "actorName"
      FROM support_ticket_events e LEFT JOIN users u ON u.id=e.actor_id WHERE e.ticket_id=$1 ORDER BY e.created_at DESC,e.id DESC LIMIT 100`, [id]);
    return NextResponse.json({ ticket: result.rows[0], messages: messages.rows, events: events.rows, canViewAll: canViewAllSupportTickets(actor), actorId: actor.id });
  } catch (error) { return jsonError(error); }
}

export async function POST(request: Request, context: RouteContext) {
  try {
    const actor = await requireAnyPermission(...supportPermissions);
    assertSameOrigin(request);
    const { id: ticketId } = await context.params;
    const id = requiredUuid(ticketId, 'Ticket');
    const preflight = await visibleTicket(id, actor);
    if (!hasPermission(actor, 'support.reply') && !(preflight.createdBy === actor.id && hasPermission(actor, 'support.create'))) {
      throw new AuthorizationError('You do not have permission to reply to this ticket.');
    }
    if (['CLOSED', 'REJECTED'].includes(preflight.status)) {
      throw new Error('VALIDATION:Closed or rejected tickets cannot receive replies.');
    }
    const contentType=request.headers.get('content-type')?.split(';',1)[0].trim().toLowerCase();
    if(contentType==='multipart/form-data'){
      const quota=await consumeRequestQuota('support.upload',actor.id,MAX_SUPPORT_UPLOADS_PER_HOUR,60*60_000);
      if(!quota.allowed)return NextResponse.json({error:'تم الوصول إلى حد رفع المرفقات مؤقتًا. حاول مرة أخرى بعد ساعة.'},{status:429,headers:{'Retry-After':'3600','Cache-Control':'no-store'}});
    }
    const form = await readLimitedFormData(request, MAX_SUPPORT_UPLOAD_BYTES);
    if (form.getAll('message').length > 1 || Array.from(form.keys()).some(key => key !== 'message' && key !== 'files')) throw new Error('VALIDATION:Upload contains unexpected fields.');
    const rawMessage = form.get('message');
    if (rawMessage !== null && typeof rawMessage !== 'string') throw new Error('VALIDATION:Message must be text.');
    const messageText = (rawMessage || '').trim();
    if (messageText.length > 4000) throw new Error('VALIDATION:Message must be at most 4,000 characters.');
    const entries = form.getAll('files');
    if (entries.length > MAX_SUPPORT_FILES_PER_MESSAGE) throw new Error('VALIDATION:Attach no more than three files to one message.');
    const files: {name:string;contentType:string;bytes:Uint8Array;sha256:string}[] = [];
    let totalFileBytes = 0;
    for (const entry of entries) {
      if (typeof entry === 'string' || !(entry instanceof NodeFile)) throw new Error('VALIDATION:Every attachment must be a file.');
      if (entry.size < 1 || entry.size > MAX_SUPPORT_FILE_BYTES) throw new Error('VALIDATION:Each attachment must be smaller than 5 MB.');
      totalFileBytes += entry.size;
      if (totalFileBytes > MAX_SUPPORT_UPLOAD_BYTES - 64 * 1024) throw new Error('VALIDATION:Attachments exceed the combined size limit.');
      const bytes = new Uint8Array(await entry.arrayBuffer());
      files.push(await normalizeSupportAttachment(entry.name,entry.type,bytes));
    }
    if (!messageText && files.length === 0) throw new Error('VALIDATION:Write a message or attach at least one file.');
    const saved = await transaction(async client => {
      const result = await client.query<TicketRow>(`SELECT id,ticket_number::text AS "ticketNumber",branch_id AS "branchId",subject,priority,status,created_by AS "createdBy",assigned_to AS "assignedTo",description
        FROM support_tickets WHERE id=$1 FOR UPDATE`, [id]);
      const ticket = result.rows[0];
      if (!ticket) throw new Error('VALIDATION:Ticket was not found.');
      assertCanViewSupportTicket(actor, ticket);
      if (!hasPermission(actor, 'support.reply') && !(ticket.createdBy === actor.id && hasPermission(actor, 'support.create'))) throw new AuthorizationError('You do not have permission to reply to this ticket.');
      if (['CLOSED','REJECTED'].includes(ticket.status)) throw new Error('VALIDATION:Closed or rejected tickets cannot receive replies.');
      const storedMessage = messageText || (files.length ? 'مرفقات مضافة إلى التذكرة.' : '');
      const message = (await client.query(`INSERT INTO support_ticket_messages(ticket_id,author_id,message) VALUES($1,$2,$3) RETURNING id,created_at AS "createdAt"`, [id,actor.id,storedMessage])).rows[0];
      const attachments=[];
      for (const file of files) {
        const attachment=(await client.query(`INSERT INTO support_ticket_attachments(ticket_id,message_id,original_name,content_type,file_size,sha256,file_data,created_by)
          VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id,original_name AS "fileName",content_type AS "contentType",file_size AS size`,
        [id,message.id,file.name,file.contentType,file.bytes.length,file.sha256,Buffer.from(file.bytes),actor.id])).rows[0];
        attachments.push(attachment);
      }
      await client.query(`UPDATE support_tickets SET updated_at=now(),
        first_response_at=CASE WHEN first_response_at IS NULL AND created_by<>$2 THEN now() ELSE first_response_at END WHERE id=$1`, [id,actor.id]);
      await client.query(`INSERT INTO support_ticket_events(ticket_id,actor_id,event_type,next_value,note) VALUES($1,$2,'REPLIED','COMMENT',$3)`, [id,actor.id,files.length?`${files.length} attachment(s)`:null]);
      await client.query(`INSERT INTO audit_logs(user_id,action,entity_type,entity_id,after_data) VALUES($1,'SUPPORT_TICKET_REPLIED','support_ticket',$2,$3)`, [actor.id,id,JSON.stringify({ attachmentCount:files.length, messageLength:messageText.length })]);
      const recipients = await client.query<{id:string}>(`SELECT DISTINCT recipient.id FROM users recipient
        WHERE recipient.id<>$1 AND recipient.id IN ($2::uuid,$3::uuid)
          AND recipient.active=true AND (recipient.branch_id=$5 OR recipient.branch_id IS NULL)
          AND EXISTS (SELECT 1 FROM (
            SELECT p.code FROM user_roles ur JOIN role_permissions rp ON rp.role_id=ur.role_id JOIN permissions p ON p.id=rp.permission_id WHERE ur.user_id=recipient.id
            UNION SELECT p.code FROM user_permission_grants g JOIN permissions p ON p.id=g.permission_id WHERE g.user_id=recipient.id AND g.revoked_at IS NULL AND g.starts_at<=now() AND g.expires_at>now()
          ) effective WHERE effective.code=ANY($4::text[]))`, [actor.id,ticket.createdBy,ticket.assignedTo,['notifications.view',...supportPermissions,'system.admin'],ticket.branchId]);
      const ref=supportTicketReference(ticket.ticketNumber);
      const notificationTitle=`رد جديد على ${ref}`;
      const notificationBody=messageText.slice(0,180)||(files.length?`${files.length} مرفق جديد`:ticket.subject);
      for (const recipient of recipients.rows) await client.query(`INSERT INTO notifications(user_id,severity,title,body,entity_type,entity_id) VALUES($1,$2,$3,$4,'support_ticket',$5)`, [recipient.id,supportNotificationSeverity(ticket.priority),notificationTitle,notificationBody,id]);
      return {message:{...message,messageText:storedMessage,authorId:actor.id,authorName:actor.displayName,messageType:'COMMENT',attachments}};
    });
    return NextResponse.json({ ok:true,...saved }, { status:201 });
  } catch (error) { return jsonError(error); }
}

export async function PATCH(request: Request, context: RouteContext) {
  try {
    assertSameOrigin(request);
    const actor = await requireAnyPermission(...supportPermissions);
    const { id: ticketId } = await context.params;
    const id = requiredUuid(ticketId, 'Ticket');
    const body = await readJsonObject(request);
    const action = requiredString(body.action, 'Action');
    const updated = await transaction(async client => {
      const result = await client.query<TicketRow>(`SELECT id,ticket_number::text AS "ticketNumber",branch_id AS "branchId",subject,priority,status,created_by AS "createdBy",assigned_to AS "assignedTo",description
        FROM support_tickets WHERE id=$1 FOR UPDATE`, [id]);
      const ticket = result.rows[0];
      if (!ticket) throw new Error('VALIDATION:Ticket was not found.');
      assertCanViewSupportTicket(actor, ticket);
      let eventType = '';
      let previousValue: string | null = null;
      let nextValue: string | null = null;
      let note: string | null = null;
      let notificationTitle = '';
      let notificationBody = '';
      let notificationSeverity = supportNotificationSeverity(ticket.priority);
      let messageText: string | null = null;

      if (action === 'reply') {
        if (!hasPermission(actor, 'support.reply') && !(ticket.createdBy === actor.id && hasPermission(actor, 'support.create'))) throw new AuthorizationError('You do not have permission to reply to this ticket.');
        if (['CLOSED','REJECTED'].includes(ticket.status)) throw new Error('VALIDATION:Closed or rejected tickets cannot receive replies.');
        messageText = requiredString(body.message, 'Message');
        if (messageText.length > 4000) throw new Error('VALIDATION:Message must be at most 4,000 characters.');
        await client.query('INSERT INTO support_ticket_messages(ticket_id,author_id,message) VALUES($1,$2,$3)', [id, actor.id, messageText]);
        await client.query(`UPDATE support_tickets SET updated_at=now(),
          first_response_at=CASE WHEN first_response_at IS NULL AND created_by<>$2 THEN now() ELSE first_response_at END WHERE id=$1`, [id,actor.id]);
        eventType = 'REPLIED'; nextValue = 'COMMENT'; notificationTitle = `رد جديد على ${supportTicketReference(ticket.ticketNumber)}`;
        notificationBody = messageText.slice(0, 240);
      } else if (action === 'approve') {
        if (!hasPermission(actor, 'support.approve')) throw new AuthorizationError('You do not have permission to approve tickets.');
        if (!canApproveSupportTicket(ticket.createdBy, actor.id)) throw new AuthorizationError('The ticket creator cannot approve or reject their own ticket.');
        if (ticket.status !== 'PENDING_APPROVAL') throw new Error('VALIDATION:This ticket is not awaiting approval.');
        if (typeof body.approved !== 'boolean') throw new Error('VALIDATION:Choose whether to approve or reject the ticket.');
        note = typeof body.note === 'string' ? body.note.trim().slice(0, 1000) || null : null;
        previousValue = ticket.status; nextValue = body.approved ? 'OPEN' : 'REJECTED'; eventType = body.approved ? 'APPROVED' : 'REJECTED';
        await client.query(`UPDATE support_tickets SET status=$2,approved_by=$3,approved_at=now(),approval_note=$4,updated_at=now(),
          due_at=now()+($5::int * interval '1 hour'),resolved_at=NULL WHERE id=$1`, [id, nextValue, actor.id, note, supportSlaHours(ticket.priority)]);
        messageText = `${body.approved ? 'تم اعتماد التذكرة وبدأت معالجتها.' : 'تم رفض التذكرة.'}${note ? ` ${note}` : ''}`;
        await client.query(`INSERT INTO support_ticket_messages(ticket_id,author_id,message,message_type) VALUES($1,$2,$3,'SYSTEM')`, [id, actor.id, messageText]);
        notificationTitle = body.approved ? `تم اعتماد ${supportTicketReference(ticket.ticketNumber)}` : `تم رفض ${supportTicketReference(ticket.ticketNumber)}`;
        notificationBody = note || ticket.subject;
      } else if (action === 'status') {
        if (!hasPermission(actor, 'support.manage')) throw new AuthorizationError('You do not have permission to change ticket status.');
        const status = body.status as SupportStatus;
        if (!supportStatuses.includes(status) || !canTransitionSupportStatus(ticket.status, status)) throw new Error('VALIDATION:This status change is not allowed.');
        previousValue = ticket.status; nextValue = status; eventType = 'STATUS_CHANGED';
        const reopening = ['RESOLVED','CLOSED'].includes(ticket.status) && status === 'OPEN';
        await client.query(`UPDATE support_tickets SET status=$2,updated_at=now(),
          due_at=CASE WHEN $3::boolean THEN now()+($4::int * interval '1 hour') ELSE due_at END,
          resolved_at=CASE WHEN $2 IN ('RESOLVED','CLOSED') THEN COALESCE(resolved_at,now()) WHEN $3::boolean THEN NULL ELSE resolved_at END
          WHERE id=$1`, [id, status, reopening, supportSlaHours(ticket.priority)]);
        notificationTitle = `تحديث حالة ${supportTicketReference(ticket.ticketNumber)}`; notificationBody = status;
      } else if (action === 'priority') {
        if (!hasPermission(actor, 'support.manage')) throw new AuthorizationError('You do not have permission to change ticket priority.');
        if (['CLOSED', 'REJECTED'].includes(ticket.status)) throw new Error('VALIDATION:Closed or rejected tickets cannot change priority.');
        const priority = body.priority as SupportPriority;
        if (!supportPriorities.includes(priority)) throw new Error('VALIDATION:Choose a valid priority.');
        if (priority === ticket.priority) return { ticketId: id, eventType: 'UNCHANGED', nextValue: priority };
        previousValue = ticket.priority; nextValue = priority; eventType = 'PRIORITY_CHANGED'; notificationSeverity = supportNotificationSeverity(priority);
        await client.query(`UPDATE support_tickets SET priority=$2,updated_at=now(),
          due_at=CASE WHEN status NOT IN ('RESOLVED','CLOSED','REJECTED') THEN now()+($3::int * interval '1 hour') ELSE due_at END WHERE id=$1`, [id, priority, supportSlaHours(priority)]);
        notificationTitle = `تغيير أهمية ${supportTicketReference(ticket.ticketNumber)}`; notificationBody = priority;
      } else if (action === 'assign') {
        if (!hasPermission(actor, 'support.assign') && !hasPermission(actor, 'support.manage')) throw new AuthorizationError('You do not have permission to assign tickets.');
        const assigneeId = body.assigneeId === null ? null : requiredUuid(body.assigneeId, 'Assignee');
        if (assigneeId) {
          const eligible = await client.query(`SELECT 1 FROM users u WHERE u.id=$1 AND u.active=true AND (u.branch_id=$2 OR u.branch_id IS NULL)
            AND EXISTS (SELECT 1 FROM (
              SELECT p.code FROM user_roles ur JOIN role_permissions rp ON rp.role_id=ur.role_id JOIN permissions p ON p.id=rp.permission_id WHERE ur.user_id=u.id
              UNION SELECT p.code FROM user_permission_grants g JOIN permissions p ON p.id=g.permission_id WHERE g.user_id=u.id AND g.revoked_at IS NULL AND g.starts_at<=now() AND g.expires_at>now()
            ) effective WHERE effective.code=ANY($3::text[]))`, [assigneeId, ticket.branchId, ['support.view','support.manage','support.approve','support.assign','system.admin']]);
          if (!eligible.rowCount) throw new Error('VALIDATION:Choose an active support user from this branch.');
        }
        previousValue = ticket.assignedTo; nextValue = assigneeId; eventType = 'ASSIGNED';
        await client.query('UPDATE support_tickets SET assigned_to=$2,updated_at=now() WHERE id=$1', [id, assigneeId]);
        notificationTitle = assigneeId ? `تم إسناد ${supportTicketReference(ticket.ticketNumber)}` : `تم إلغاء إسناد ${supportTicketReference(ticket.ticketNumber)}`;
        notificationBody = ticket.subject;
        if (assigneeId && assigneeId !== actor.id) await client.query(`INSERT INTO notifications(user_id,severity,title,body,entity_type,entity_id) VALUES($1,$2,$3,$4,'support_ticket',$5)`, [assigneeId, notificationSeverity, notificationTitle, notificationBody, id]);
        if (ticket.createdBy !== actor.id && ticket.createdBy !== assigneeId) {
          const activeCreator = await client.query('SELECT 1 FROM users WHERE id=$1 AND active=true AND (branch_id=$2 OR branch_id IS NULL)', [ticket.createdBy, ticket.branchId]);
          if (activeCreator.rowCount) {
            await client.query(`INSERT INTO notifications(user_id,severity,title,body,entity_type,entity_id) VALUES($1,'INFO',$2,$3,'support_ticket',$4)`, [ticket.createdBy, notificationTitle, notificationBody, id]);
          }
        }
      } else {
        throw new Error('VALIDATION:Choose a supported ticket action.');
      }

      if (eventType) await client.query(`INSERT INTO support_ticket_events(ticket_id,actor_id,event_type,previous_value,next_value,note) VALUES($1,$2,$3,$4,$5,$6)`, [id, actor.id, eventType, previousValue, nextValue, note]);
      if (action !== 'reply') await client.query(`INSERT INTO audit_logs(user_id,action,entity_type,entity_id,before_data,after_data) VALUES($1,$2,'support_ticket',$3,$4,$5)`, [actor.id, `SUPPORT_TICKET_${eventType}`, id, JSON.stringify({ value: previousValue }), JSON.stringify({ value: nextValue, note })]);

      if (action !== 'assign') {
        const recipients = await client.query<{id:string}>(`SELECT DISTINCT recipient.id FROM users recipient
          WHERE recipient.id<>$1 AND recipient.id IN ($2::uuid,$3::uuid)
            AND recipient.active=true AND (recipient.branch_id=$5 OR recipient.branch_id IS NULL)
            AND EXISTS (SELECT 1 FROM (
              SELECT p.code FROM user_roles ur JOIN role_permissions rp ON rp.role_id=ur.role_id JOIN permissions p ON p.id=rp.permission_id WHERE ur.user_id=recipient.id
              UNION SELECT p.code FROM user_permission_grants g JOIN permissions p ON p.id=g.permission_id WHERE g.user_id=recipient.id AND g.revoked_at IS NULL AND g.starts_at<=now() AND g.expires_at>now()
            ) effective WHERE effective.code=ANY($4::text[]))`, [actor.id, ticket.createdBy, ticket.assignedTo, ['notifications.view', ...supportPermissions, 'system.admin'], ticket.branchId]);
        for (const recipient of recipients.rows) {
          await client.query(`INSERT INTO notifications(user_id,severity,title,body,entity_type,entity_id) VALUES($1,$2,$3,$4,'support_ticket',$5)`, [recipient.id, notificationSeverity, notificationTitle, notificationBody, id]);
        }
      }
      return { ticketId: id, eventType, nextValue };
    });
    return NextResponse.json({ ok: true, ...updated });
  } catch (error) { return jsonError(error); }
}
