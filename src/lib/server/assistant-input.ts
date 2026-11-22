import { supportCategories, supportPriorities } from '@/lib/domain/support';
import { requiredUuid } from '@/lib/server/http';
import type { AssistantChatRequest, ComplaintSubmission } from './assistant-types';

function fields(body: Record<string, unknown>, allowed: readonly string[]): void {
  if (Object.keys(body).some(key => !allowed.includes(key))) throw new Error('VALIDATION:Unexpected assistant field.');
}

function text(value: unknown, label: string, maximum: number, minimum = 1): string {
  if (typeof value !== 'string' || value.trim().length < minimum || value.length > maximum || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(value)) {
    throw new Error(`VALIDATION:${label} is invalid.`);
  }
  return value.trim();
}

export function ticketReferenceValue(value: unknown): string {
  const reference = text(value, 'Ticket reference', 24).toUpperCase();
  const matched = /^(?:SR-)?0*([1-9]\d{0,17})$/u.exec(reference);
  if (!matched) throw new Error('VALIDATION:Ticket reference is invalid.');
  return matched[1];
}

export function parseComplaintSubmission(body: Record<string, unknown>): ComplaintSubmission {
  fields(body, ['subject', 'category', 'priority', 'description', 'branchId', 'contactName', 'contactPhone']);
  const category = body.category ?? 'GENERAL';
  const priority = body.priority ?? 'NORMAL';
  if (typeof category !== 'string' || !supportCategories.some(value => value === category)) throw new Error('VALIDATION:Support category is invalid.');
  if (typeof priority !== 'string' || !supportPriorities.some(value => value === priority)) throw new Error('VALIDATION:Support priority is invalid.');
  return {
    subject: text(body.subject, 'Subject', 150, 3), description: text(body.description, 'Description', 5000, 10),
    category: category as ComplaintSubmission['category'], priority: priority as ComplaintSubmission['priority'],
    branchId: body.branchId === undefined ? undefined : requiredUuid(body.branchId, 'Branch'),
    contactName: body.contactName === undefined ? undefined : text(body.contactName, 'Contact name', 100),
    contactPhone: body.contactPhone === undefined ? undefined : text(body.contactPhone, 'Contact phone', 50),
  };
}

export function parseAssistantChat(body: Record<string, unknown>): AssistantChatRequest {
  fields(body, ['message', 'history']);
  const message = text(body.message, 'Message', 2000);
  if (body.history !== undefined && (!Array.isArray(body.history) || body.history.length > 8)) throw new Error('VALIDATION:Assistant history exceeds eight messages.');
  const history: NonNullable<AssistantChatRequest['history']> = [];
  let total = message.length;
  const entries: unknown[] = Array.isArray(body.history) ? body.history : [];
  for (const item of entries) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw new Error('VALIDATION:Assistant history is invalid.');
    const entry = item as Record<string, unknown>;
    fields(entry, ['role', 'parts']);
    if (entry.role !== 'user' && entry.role !== 'model') throw new Error('VALIDATION:Assistant history role is invalid.');
    const parts = text(entry.parts, 'History message', 4000);
    total += parts.length;
    if (total > 12_000) throw new Error('VALIDATION:Assistant conversation is too long.');
    history.push({ role: entry.role, parts });
  }
  return { message, history };
}

export type AssistantAction =
  | { action: 'chat'; input: AssistantChatRequest }
  | { action: 'query_ticket'; ticketNumber: string }
  | { action: 'create_ticket'; input: ComplaintSubmission }
  | { action: 'quick_report'; reportType: 'sales' | 'inventory' | 'shifts' };

export function parseAssistantAction(body: Record<string, unknown>): AssistantAction {
  const { action = 'chat', ...payload } = body;
  if (action === 'chat') return { action, input: parseAssistantChat(payload) };
  if (action === 'create_ticket') return { action, input: parseComplaintSubmission(payload) };
  if (action === 'query_ticket') { fields(payload, ['ticketNumber']); return { action, ticketNumber: ticketReferenceValue(payload.ticketNumber) }; }
  if (action === 'quick_report') {
    fields(payload, ['reportType']);
    if (payload.reportType !== 'sales' && payload.reportType !== 'inventory' && payload.reportType !== 'shifts') throw new Error('VALIDATION:Report type is invalid.');
    return { action, reportType: payload.reportType };
  }
  throw new Error('VALIDATION:Assistant action is invalid.');
}
