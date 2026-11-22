const ticketPermissions = ['support.view', 'support.create', 'support.reply', 'support.manage', 'support.approve', 'support.assign'] as const;

export function assistantSupportAccess(permissions: readonly string[]) {
  const admin = permissions.includes('system.admin');
  return {
    canQuery: admin || ticketPermissions.some(permission => permissions.includes(permission)),
    canCreate: admin || permissions.includes('support.create'),
  };
}
