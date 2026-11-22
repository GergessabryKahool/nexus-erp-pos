import type { Permission } from './permissions';
// Operational supervisor, always scoped to a branch. No user administration,
// credential changes, backend access, backups or commission/cash disbursements.
export const supervisorPermissions:Permission[]=[
 'dashboard.view','products.view','products.create','products.edit',
 'inventory.view','inventory.receive','inventory.issue','inventory.count','inventory.transfer',
 'transfers.create','transfers.approve','transfers.dispatch','transfers.receive',
 'purchases.view','purchases.create','purchases.receive','sales.view','sales.create','sales.return',
 'customers.view','customers.manage','suppliers.view','suppliers.manage','reports.view',
 'shifts.open','shifts.close','online.view','online.create','online.prepare','online.dispatch','online.deliver','online.return','online.couriers','online.print','online.shipping',
 'devices.inspect','devices.service','salesportal.access','notifications.view',
 'support.view','support.create','support.reply','support.manage','support.approve','support.assign'
];

// Branch-scoped service desk access; approval stays with a separate manager role.
export const customerServicePermissions:Permission[]=[
 'dashboard.view','customers.view','sales.view','notifications.view',
 'support.view','support.create','support.reply','support.manage','support.assign'
];

// Lets a manager review approval-required complaints without granting edit or reply access.
export const supportApproverPermissions:Permission[]=[
 'dashboard.view','notifications.view','support.view','support.approve'
];

export const supportRolePresets={
 CUSTOMER_SERVICE:customerServicePermissions,
 SUPPORT_APPROVER:supportApproverPermissions,
} as const;

export type UserRolePreset='SUPERVISOR'|'CUSTOMER_SERVICE'|'SUPPORT_APPROVER';
