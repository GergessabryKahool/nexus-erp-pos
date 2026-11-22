import { connectedView, existingServerViews, navigationAliases } from '@/lib/view-routing';

const dedicatedWorkspaces = new Set([...existingServerViews, 'profile', 'support', 'backend', 'notifications']);
type WorkspaceHistory = Pick<History, 'state' | 'pushState' | 'replaceState'>;

/** Validate actual render destinations, including shell links outside the menu. */
export function resolveWorkspaceTab(requested: string | null | undefined): string | null {
  if (!requested) return null;
  const target = navigationAliases[requested] || requested;
  return connectedView(target) || dedicatedWorkspaces.has(target) ? target : null;
}

export function workspaceFromSearch(search: string, homeTab: string): string {
  return resolveWorkspaceTab(new URLSearchParams(search).get('tab')) || homeTab;
}

/** Only the workspace identifier enters the URL; form/cart data stays in memory. */
export function workspaceUrl(currentHref: string, tab: string, homeTab: string): string {
  const target = resolveWorkspaceTab(tab);
  if (!target) throw new Error('Unknown workspace');
  const url = new URL(currentHref);
  if (target === homeTab) url.searchParams.delete('tab');
  else url.searchParams.set('tab', target);
  return url.pathname + url.search + url.hash;
}

/** Preserve Next's router state and avoid duplicate entries for the same view. */
export function syncWorkspaceHistory(history: WorkspaceHistory, currentHref: string, tab: string, homeTab: string, mode: 'push' | 'replace' = 'push'): void {
  const target = resolveWorkspaceTab(tab);
  if (!target) return;
  const current = new URL(currentHref);
  const nextUrl = workspaceUrl(currentHref, target, homeTab);
  if (mode === 'push' && workspaceFromSearch(current.search, homeTab) === target) return;
  if (current.pathname + current.search + current.hash === nextUrl) return;
  if (mode === 'replace') history.replaceState(history.state, '', nextUrl);
  else history.pushState(history.state, '', nextUrl);
}
