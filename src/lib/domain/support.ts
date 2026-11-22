export const supportCategories = ['GENERAL', 'TECHNICAL', 'ACCESS', 'SALES', 'INVENTORY', 'CUSTOMER', 'OTHER'] as const;
export const supportPriorities = ['NORMAL', 'IMPORTANT', 'URGENT', 'CRITICAL'] as const;
export const supportStatuses = ['PENDING_APPROVAL', 'OPEN', 'IN_PROGRESS', 'WAITING', 'RESOLVED', 'CLOSED', 'REJECTED'] as const;

export type SupportCategory = typeof supportCategories[number];
export type SupportPriority = typeof supportPriorities[number];
export type SupportStatus = typeof supportStatuses[number];

export function supportSlaHours(priority: SupportPriority): number {
  return ({ CRITICAL: 1, URGENT: 4, IMPORTANT: 24, NORMAL: 72 } as const)[priority];
}

const transitions: Record<SupportStatus, readonly SupportStatus[]> = {
  PENDING_APPROVAL: [],
  OPEN: ['IN_PROGRESS', 'WAITING', 'RESOLVED'],
  IN_PROGRESS: ['WAITING', 'RESOLVED'],
  WAITING: ['IN_PROGRESS', 'RESOLVED'],
  RESOLVED: ['OPEN', 'CLOSED'],
  CLOSED: ['OPEN'],
  REJECTED: [],
};

export function canTransitionSupportStatus(from: string, to: string): boolean {
  return supportStatuses.includes(from as SupportStatus) && transitions[from as SupportStatus].includes(to as SupportStatus);
}

export function canApproveSupportTicket(creatorId: string, actorId: string): boolean {
  return creatorId !== actorId;
}

export function supportNotificationSeverity(priority: SupportPriority): 'INFO' | 'WARNING' | 'CRITICAL' {
  if (priority === 'CRITICAL') return 'CRITICAL';
  if (priority === 'IMPORTANT' || priority === 'URGENT') return 'WARNING';
  return 'INFO';
}

export function supportTicketReference(value: string | number): string {
  return `SR-${String(value).padStart(6, '0')}`;
}
