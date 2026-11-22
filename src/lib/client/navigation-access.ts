import policies from './navigation-policies.json';
import { connectedView, navigationAliases } from '@/lib/view-routing';
import { onlinePages } from '@/lib/online-config';
import type { Node } from '@/features/retail/models';

// Read policies copied from server metadata and checked against it in tests.
// These hide unavailable UI; server authorization remains mandatory.
export const navigationPolicies = policies;
export function canReadResource(resource: string, permissions: readonly string[]) {
  return permissions.includes('system.admin') || permissions.includes((policies.resources as Record<string,string>)[resource]);
}
export function canOpenAction(action: string, permissions: readonly string[]) {
  return permissions.includes('system.admin') || permissions.includes((policies.actions as Record<string,string>)[action]);
}
export function canOpenWorkspace(id: string, permissions: readonly string[]): boolean {
  const target = navigationAliases[id] || id;
  if (permissions.includes('system.admin')) return true;
  const any = (...required: string[]) => required.some(permission=>permissions.includes(permission));
  if (['profile','settings-account','settings','settings-general'].includes(target)) return true;
  if (target==='backend') return any('backend.view');
  if (target==='settings-system') return any('settings.operations');
  if (target==='settings-pos') return any('settings.sales','settings.receipts','settings.operations');
  if (['pos','pos-new'].includes(target)) return any('sales.create');
  if (['pos-returns','sales-return-new','sales-return-review'].includes(target)) return any('sales.view');
  if (target==='report-online-import') return any('online.import') && any('online.view');
  if (target==='reports'||target.startsWith('report-')) return any('reports.view');
  if (['shifts','shift-open','shift-current','shift-close','shift-history','open-shifts','shift-history2','shift-match','cash-in','cash-out','cash-review','pos-shifts','pos-cash'].includes(target)) return any('cash.view');
  if (target==='support') return any('support.view','support.create','support.reply','support.manage','support.approve','support.assign');
  if (target.startsWith('online')) {
    const page=onlinePages.find(page=>page.id===target);
    return any('online.view') && (!page || any(page.permission));
  }
  const view=connectedView(target);
  if (view?.kind==='resource') return canReadResource(view.view,permissions);
  if (view?.kind==='action') return canOpenAction(view.view,permissions);
  const key=view?.view || target;
  if (key==='restaurant' && /floor|table-orders/.test(target)) return any('restaurant.tables');
  if (key==='restaurant' && ['restaurant-order-new','restaurant-pos'].includes(target)) return any('restaurant.orders');
  const policy=(policies.workflows as Record<string,{any?:string[];all?:string[];authenticated?:boolean}>)[key];
  return Boolean(policy && (policy.authenticated || ((!policy.all || policy.all.every(permission=>permissions.includes(permission))) && (!policy.any || policy.any.some(permission=>permissions.includes(permission))))));
}

export function accessibleNavigation(nodes: Node[], permissions: readonly string[]): Node[] {
  return nodes.flatMap(node=>{
    const children=node.children ? accessibleNavigation(node.children,permissions) : undefined;
    const own=!node.groupOnly && canOpenWorkspace(node.id,permissions);
    if (!own && !children?.length) return [];
    return [{...node,children:children?.length?children:undefined,groupOnly:node.groupOnly || !own}];
  });
}
