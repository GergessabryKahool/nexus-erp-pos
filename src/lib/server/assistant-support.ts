import { query, transaction } from '@/lib/server/db';
import { type Actor, AuthenticationError, AuthorizationError, assertActorBranch } from '@/lib/server/auth';
import { supportTicketReference, supportSlaHours, supportNotificationSeverity } from '@/lib/domain/support';
import { canViewAllSupportTickets, hasPermission, supportPermissions } from '@/lib/server/support';
import { requiredUuid } from '@/lib/server/http';
import { parseComplaintSubmission, ticketReferenceValue } from './assistant-input';
import type { ComplaintSubmission } from './assistant-types';
import { consumeRequestQuota } from './request-rate-limit';
import { HttpError } from './errors';

export function assertAssistantSupportAccess(actor: Actor | null | undefined, create = false): Actor {
  if (!actor) throw new AuthenticationError('يرجى تسجيل الدخول لمتابعة تذاكر الدعم.');
  if (create ? !hasPermission(actor, 'support.create') : !supportPermissions.some(permission => hasPermission(actor, permission))) {
    throw new AuthorizationError('لا تملك الصلاحية المطلوبة لتذاكر الدعم.');
  }
  return actor;
}

/**
 * Query complaint / support ticket details by ticketNumber or Reference
 */
export async function queryComplaintStatus(identifier: string, caller?: Actor | null) {
  const actor = assertAssistantSupportAccess(caller);
  const numericMatch = ticketReferenceValue(identifier);

  const ticketRes = await query<{
    id: string;
    ticket_number: string;
    subject: string;
    category: string;
    priority: string;
    status: string;
    description: string;
    created_at: string;
    due_at: string | null;
    resolved_at: string | null;
    branch_name: string;
    creator_name: string;
    assignee_name: string | null;
  }>(
    `SELECT t.id, t.ticket_number::text, t.subject, t.category, t.priority, t.status, t.description,
            t.created_at, t.due_at, t.resolved_at, b.name AS branch_name,
            creator.display_name AS creator_name, assignee.display_name AS assignee_name
     FROM support_tickets t
     JOIN branches b ON b.id = t.branch_id
     JOIN users creator ON creator.id = t.created_by
     LEFT JOIN users assignee ON assignee.id = t.assigned_to
     WHERE t.ticket_number::text = $1
       AND ($2::uuid IS NULL OR t.branch_id=$2)
       AND ($3::boolean OR t.created_by=$4)
     LIMIT 1`,
    [numericMatch, actor.branchId, canViewAllSupportTickets(actor), actor.id]
  );

  const ticket = ticketRes.rows[0];
  if (!ticket) return null;

  const [messagesRes, eventsRes] = await Promise.all([
    query<{ message: string; created_at: string; author_name: string }>(
      `SELECT m.message, m.created_at, COALESCE(u.display_name, 'النظام') AS author_name
       FROM (
         SELECT id,message,created_at,author_id FROM support_ticket_messages
         WHERE ticket_id=$1 ORDER BY created_at DESC,id DESC LIMIT 10
       ) m
       LEFT JOIN users u ON u.id = m.author_id
       ORDER BY m.created_at ASC,m.id ASC`,
      [ticket.id]
    ),
    query<{ event_type: string; previous_value: string | null; next_value: string | null; created_at: string; actor_name: string }>(
      `SELECT e.event_type, e.previous_value, e.next_value, e.created_at, COALESCE(u.display_name, 'النظام') AS actor_name
       FROM support_ticket_events e
       LEFT JOIN users u ON u.id = e.actor_id
       WHERE e.ticket_id = $1 ORDER BY e.created_at DESC LIMIT 5`,
      [ticket.id]
    ),
  ]);

  const statusTranslations: Record<string, string> = {
    PENDING_APPROVAL: 'بانتظار الاعتماد',
    OPEN: 'مفتوحة / قيد المراجعة',
    IN_PROGRESS: 'جارٍ العمل عليها',
    WAITING: 'في انتظار رد العميل / المتابعة',
    RESOLVED: 'تم الحل بنجاح',
    CLOSED: 'مغلقة',
    REJECTED: 'مرفوضة',
  };

  const priorityTranslations: Record<string, string> = {
    NORMAL: 'عادية',
    IMPORTANT: 'هامة',
    URGENT: 'عاجلة',
    CRITICAL: 'حرجة',
  };

  const categoryTranslations: Record<string, string> = {
    GENERAL: 'عامة',
    TECHNICAL: 'مشكلة فنية وتقنية',
    ACCESS: 'صلاحيات ودخول',
    SALES: 'مبيعات وفواتير',
    INVENTORY: 'مخزون وبضائع',
    CUSTOMER: 'خدمة عملاء',
    OTHER: 'أخرى',
  };

  return {
    ticketNumber: ticket.ticket_number,
    reference: supportTicketReference(ticket.ticket_number),
    subject: ticket.subject,
    category: ticket.category,
    categoryArabic: categoryTranslations[ticket.category] || ticket.category,
    priority: ticket.priority,
    priorityArabic: priorityTranslations[ticket.priority] || ticket.priority,
    status: ticket.status,
    statusArabic: statusTranslations[ticket.status] || ticket.status,
    description: ticket.description,
    branchName: ticket.branch_name,
    creatorName: ticket.creator_name,
    assigneeName: ticket.assignee_name || 'لم تسند لموظف بعد',
    createdAt: ticket.created_at,
    dueAt: ticket.due_at,
    resolvedAt: ticket.resolved_at,
    messages: messagesRes.rows.map(m => ({
      message: m.message,
      createdAt: m.created_at,
      author: m.author_name,
    })),
    events: eventsRes.rows.map(e => ({
      type: e.event_type,
      at: e.created_at,
      actor: e.actor_name,
    })),
  };
}

/**
 * Create a new complaint / support ticket safely
 */
export async function createComplaintTicket(data: ComplaintSubmission, caller?: Actor | null) {
  const actor = assertAssistantSupportAccess(caller, true);
  const input = parseComplaintSubmission({ ...data });
  if (input.branchId) assertActorBranch(actor, input.branchId);
  const quota = await consumeRequestQuota('assistant.ticket-create', actor.id, 10, 60 * 60_000);
  if (!quota.allowed) throw new HttpError(429, 'تم تجاوز حد إنشاء التذاكر. حاول لاحقاً.');
  return transaction(async client => {
    let branchId = input.branchId || actor.branchId;
    if (!branchId) branchId = (await client.query<{ id: string }>('SELECT id FROM branches WHERE active=true ORDER BY name,id LIMIT 1')).rows[0]?.id || null;
    if (!branchId) throw new Error('VALIDATION:لا يوجد فرع نشط لتسجيل الشكوى عليه.');
    branchId = requiredUuid(branchId, 'Branch');
    assertActorBranch(actor, branchId);
    if (!(await client.query('SELECT id FROM branches WHERE id=$1 AND active=true', [branchId])).rowCount) throw new Error('VALIDATION:الفرع غير متاح.');
    let description = input.description;
    if (input.contactName || input.contactPhone) description += `\n\n--- بيانات مقدم الشكوى ---\nالاسم: ${input.contactName || 'غير محدد'}\nالهاتف: ${input.contactPhone || 'غير محدد'}`;
    const inserted = await client.query<{ id: string; ticket_number: string }>(
      `INSERT INTO support_tickets(branch_id,subject,category,priority,status,description,created_by,due_at)
       VALUES($1,$2,$3,$4,'OPEN',$5,$6,now()+($7 * interval '1 hour')) RETURNING id,ticket_number::text`,
      [branchId, input.subject, input.category, input.priority, description, actor.id, supportSlaHours(input.priority)],
    );
    const ticket = inserted.rows[0];
    await client.query('INSERT INTO support_ticket_messages(ticket_id,author_id,message) VALUES($1,$2,$3)', [ticket.id, actor.id, description]);
    await client.query("INSERT INTO support_ticket_events(ticket_id,actor_id,event_type,next_value) VALUES($1,$2,'CREATED','OPEN')", [ticket.id, actor.id]);
    const reference = supportTicketReference(ticket.ticket_number);
    await client.query(
      `INSERT INTO notifications(user_id,severity,title,body,entity_type,entity_id)
       SELECT u.id,$1,$2,$3,'support_ticket',$4 FROM users u
       WHERE u.active=true AND u.id<>$5 AND (u.branch_id=$6 OR u.branch_id IS NULL)
       AND EXISTS(SELECT 1 FROM (
         SELECT p.code FROM user_roles ur JOIN role_permissions rp ON rp.role_id=ur.role_id JOIN permissions p ON p.id=rp.permission_id WHERE ur.user_id=u.id
         UNION SELECT p.code FROM user_permission_grants g JOIN permissions p ON p.id=g.permission_id
           WHERE g.user_id=u.id AND g.revoked_at IS NULL AND g.starts_at<=now() AND g.expires_at>now()
       ) effective WHERE code=ANY($7::text[])) ORDER BY u.id LIMIT 100`,
      [supportNotificationSeverity(input.priority), `شكوى جديدة: ${reference}`, input.subject, ticket.id, actor.id, branchId,
        ['system.admin', 'support.view', 'support.manage', 'support.approve', 'support.assign']],
    );
    await client.query(
      `INSERT INTO audit_logs(user_id,action,entity_type,entity_id,after_data)
       VALUES($1,'SUPPORT_TICKET_CREATED','support_ticket',$2,jsonb_build_object('source','assistant','reference',$3::text))`,
      [actor.id, ticket.id, reference],
    );
    return { ticketNumber: ticket.ticket_number, reference, subject: input.subject, status: 'OPEN', statusArabic: 'مفتوحة / قيد المراجعة' };
  });
}
