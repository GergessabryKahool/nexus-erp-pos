import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveWorkspaceTab, syncWorkspaceHistory, workspaceFromSearch, workspaceUrl } from '../src/lib/client/workspace-navigation';
import { shellHomeDestination } from '../src/features/retail/shell-navigation';

class MemoryHistory {
  entries: { href: string; state: unknown }[];
  index = 0;
  pushes = 0;
  replacements = 0;
  constructor(href: string, state: unknown) { this.entries = [{ href, state }]; }
  get href() { return this.entries[this.index].href; }
  get state() { return this.entries[this.index].state; }
  pushState(state: unknown, _title: string, url?: string | URL | null) {
    this.entries.splice(this.index + 1);
    this.entries.push({href: new URL(String(url), this.href).href, state});
    this.index++;
    this.pushes++;
  }
  replaceState(state: unknown, _title: string, url?: string | URL | null) {
    this.entries[this.index] = {href: new URL(String(url), this.href).href, state};
    this.replacements++;
  }
}

test('workspace destinations support aliases and valid shell links outside menu leaves', () => {
  assert.equal(resolveWorkspaceTab('sales-returns'), 'sales-return-new');
  assert.equal(resolveWorkspaceTab('report-sales'), 'report-daily');
  assert.equal(resolveWorkspaceTab('inventory-advanced'), 'stock-balance');
  for (const id of ['profile', 'settings-account', 'inventory-control', 'dashboard', 'online-dashboard', 'online-new', 'pos-new', 'support', 'notifications', 'backend']) assert.equal(resolveWorkspaceTab(id), id);
});

test('unknown, malformed and external tab values fall back to the existing permission-aware home', () => {
  for (const id of ['', 'not-a-workspace', 'https://example.com', '/backend', '../users', '__proto__', 'constructor', 'nav-sales']) assert.equal(resolveWorkspaceTab(id), null);
  assert.equal(resolveWorkspaceTab(null), null);
  assert.equal(resolveWorkspaceTab(undefined), null);
  for (const permissions of [[], ['online.view'], ['dashboard.view'], ['sales.create'], ['system.admin']]) {
    const home = shellHomeDestination(permissions, 'retail');
    assert.equal(workspaceFromSearch('?tab=unknown', home), home);
    assert.equal(workspaceFromSearch('', home), home);
  }
});

test('workspace URLs keep unrelated parameters and hashes and contain no form state', () => {
  assert.equal(workspaceUrl('https://shop.example/?campaign=stock#details', 'report-sales', 'dashboard'), '/?campaign=stock&tab=report-daily#details');
  assert.equal(workspaceUrl('https://shop.example/?campaign=stock&tab=inventory-control#details', 'dashboard', 'dashboard'), '/?campaign=stock#details');
  assert.equal(workspaceUrl('https://shop.example/?tab=online-new', 'online-dashboard', 'online-dashboard'), '/');
  assert.throws(() => workspaceUrl('https://shop.example/', 'unknown', 'dashboard'), /Unknown workspace/);
});

test('navigation preserves Next router state and pushes only a changed canonical tab', () => {
  const state = {__NA:true,__PRIVATE_NEXTJS_INTERNALS_TREE:['',{}],custom:'keep'};
  const history = new MemoryHistory('https://shop.example/?source=header', state);
  syncWorkspaceHistory(history, history.href, 'sales-returns', 'dashboard');
  assert.equal(history.pushes, 1);
  assert.equal(new URL(history.href).searchParams.get('tab'), 'sales-return-new');
  assert.equal(history.state, state);
  syncWorkspaceHistory(history, history.href, 'sales-return-new', 'dashboard');
  syncWorkspaceHistory(history, history.href, 'sales-returns', 'dashboard');
  syncWorkspaceHistory(history, history.href, 'unknown', 'dashboard');
  assert.equal(history.pushes, 1);
  assert.equal(history.replacements, 0);
  assert.equal(history.entries.length, 2);
});

test('initial and popstate normalization replace invalid tabs without creating history entries', () => {
  const state = {__NA:true};
  const history = new MemoryHistory('https://shop.example/?tab=invalid&from=bookmark#saved', state);
  const home = shellHomeDestination(['online.view']);
  const tab = workspaceFromSearch(new URL(history.href).search, home);
  syncWorkspaceHistory(history, history.href, tab, home, 'replace');
  assert.equal(tab, 'online-dashboard');
  assert.equal(history.href, 'https://shop.example/?from=bookmark#saved');
  assert.equal(history.state, state);
  assert.equal(history.entries.length, 1);
  assert.equal(history.replacements, 1);
  syncWorkspaceHistory(history, history.href, tab, home, 'replace');
  assert.equal(history.replacements, 1);
});

test('Back and Forward restore the selected workspace without pushing or losing forward history', () => {
  const state = {__NA:true};
  const history = new MemoryHistory('https://shop.example/', state);
  for (const tab of ['product-list', 'inventory-control']) syncWorkspaceHistory(history, history.href, tab, 'dashboard');
  const restore = () => {
    const tab = workspaceFromSearch(new URL(history.href).search, 'dashboard');
    syncWorkspaceHistory(history, history.href, tab, 'dashboard', 'replace');
    return tab;
  };
  history.index--;
  assert.equal(restore(), 'product-list');
  history.index--;
  assert.equal(restore(), 'dashboard');
  history.index++;
  assert.equal(restore(), 'product-list');
  history.index++;
  assert.equal(restore(), 'inventory-control');
  assert.equal(history.entries.length, 3);
  assert.equal(history.pushes, 2);
  assert.equal(history.replacements, 0);
});
