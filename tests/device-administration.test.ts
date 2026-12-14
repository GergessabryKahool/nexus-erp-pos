import assert from 'node:assert/strict';
import test from 'node:test';
import type { Pool } from 'pg';
import { parseDeviceListQuery, devicePagination, deviceListSearch } from '../src/lib/security/device-list-input';
import { listAuthorizedDevices } from '../src/lib/security/device-license';
import { authorizedDeviceDto } from '../src/lib/security/device-license-repository';
import type { AuthorizedDeviceRecord } from '../src/lib/security/device-license-repository';
import { deviceListResponse, fetchDevicePage, postDeviceAction } from '../src/features/admin-license/device-api';
import type { DeviceListResult, DeviceManagementAction } from '../src/lib/security/device-license-types';

const id = '22222222-2222-4222-8222-222222222222';
const now = new Date();
const row: AuthorizedDeviceRecord = { id, device_fingerprint: 'audit-browser-fixture', device_name: 'Synthetic device',
  browser: 'Browser', os: null, ip_address: null, status: 'blocked', duration_days: 365, activated_at: null,
  expires_at: null, last_seen_at: now, created_at: now, updated_at: now };
const result: DeviceListResult = { devices: [authorizedDeviceDto(row)], enforcement: 'required', pendingCount: 7, registeredCount: 23,
  pagination: devicePagination({ page: 2, limit: 1, status: 'blocked' }, 3) };

test('device pagination has bounded defaults and rejects unknown duplicate malformed and excessive filters', () => {
  assert.deepEqual(parseDeviceListQuery(new URLSearchParams()), { page: 1, limit: 25, status: 'all' });
  assert.deepEqual(parseDeviceListQuery(new URLSearchParams('page=10000&limit=100&status=expired')), { page: 10000, limit: 100, status: 'expired' });
  for (const query of ['page=0', 'page=-1', 'page=10001', 'page=1.5', 'page=01', 'page=NaN', 'page=', 'limit=0', 'limit=101',
    'limit=1e2', 'limit=true', 'limit=25&limit=50', 'page=1&page=2', 'status=active&status=blocked', 'status=unknown', 'status=',
    'status=ACTIVE', 'branchId=anything', 'page=1%3BDROP%20TABLE%20users']) assert.throws(() => parseDeviceListQuery(new URLSearchParams(query)), /VALIDATION:/);
});

test('filtered pagination reports both navigation directions and an empty result has one stable page', () => {
  assert.deepEqual(result.pagination, { page: 2, limit: 1, status: 'blocked', totalCount: 3, totalPages: 3, hasNextPage: true, hasPreviousPage: true });
  assert.deepEqual(devicePagination({ page: 1, limit: 25, status: 'pending' }, 0), { page: 1, limit: 25, status: 'pending', totalCount: 0, totalPages: 1, hasNextPage: false, hasPreviousPage: false });
  assert.equal(devicePagination({ page: 3, limit: 25, status: 'all' }, 25).totalPages, 1);
  assert.throws(() => devicePagination({ page: 1, limit: 25, status: 'all' }, -1));
});

test('device DTO derives expired active enrollments without changing pending or blocked states', () => {
  const expired = new Date(Date.now() - 60_000);
  assert.equal(authorizedDeviceDto({ ...row, status: 'active', expires_at: expired }).status, 'expired');
  assert.equal(authorizedDeviceDto({ ...row, status: 'active', expires_at: null }).status, 'active');
  assert.equal(authorizedDeviceDto({ ...row, status: 'active', expires_at: new Date(Date.now() + 60_000) }).status, 'active');
  assert.equal(authorizedDeviceDto({ ...row, status: 'blocked', expires_at: expired }).status, 'blocked');
  assert.equal(authorizedDeviceDto({ ...row, status: 'pending', expires_at: expired }).status, 'pending');
});

test('paged listing keeps global pending and registered totals independent of the displayed status/page', async () => {
  const original = global.__gergesPool;
  const calls: Array<{ sql: string; values: unknown[] }> = [];
  global.__gergesPool = { async query(sql: string, values: unknown[] = []) {
    calls.push({ sql, values });
    return { rows: sql.includes('device_enforcement') ? [{ device_enforcement: 'required' }]
      : sql.includes('AS registered_count') ? [{ registered_count: '23', pending_count: '7', total_count: '3' }] : [row] };
  } } as unknown as Pool;
  try {
    const page = await listAuthorizedDevices(new URLSearchParams('page=2&limit=1&status=blocked'));
    assert.deepEqual(page, result);
    assert.equal(page.devices.length, 1);
    assert.equal(page.pendingCount, 7);
    assert.equal(page.registeredCount, 23);
    assert.ok(calls.every(call => /^SELECT\s/u.test(call.sql)));
    const paged = calls.find(call => call.sql.includes('LIMIT $2 OFFSET $3'));
    assert.deepEqual(paged?.values, ['blocked', 1, 1]);
    const stats = calls.find(call => call.sql.includes('AS registered_count'));
    assert.deepEqual(stats?.values, ['blocked']);
    assert.equal(stats?.sql.includes('LIMIT'), false);
  } finally { global.__gergesPool = original; }
});

test('invalid device page input fails before any database access', async () => {
  const original = global.__gergesPool;
  let accesses = 0;
  global.__gergesPool = { async query() { accesses += 1; throw new Error('Database must not be accessed.'); } } as unknown as Pool;
  try { await assert.rejects(listAuthorizedDevices(new URLSearchParams('limit=100000')), /VALIDATION:/); assert.equal(accesses, 0); }
  finally { global.__gergesPool = original; }
});

test('device frontend requests the server page status and size with credentials and abort support', async () => {
  const controller = new AbortController();
  let requested = '';
  let options: RequestInit | undefined;
  const fetcher: typeof fetch = async (url, init) => { requested = String(url); options = init; return Response.json(result); };
  assert.deepEqual(await fetchDevicePage({ page: 2, limit: 1, status: 'blocked' }, controller.signal, fetcher), result);
  assert.equal(requested, `/api/admin/devices?${deviceListSearch({ page: 2, limit: 1, status: 'blocked' })}`);
  assert.equal(options?.credentials, 'include');
  assert.equal(options?.cache, 'no-store');
  assert.equal(options?.signal, controller.signal);
});

test('frontend rejects failed or malformed device pages instead of silently presenting an empty list', async () => {
  const query = { page: 1, limit: 25, status: 'all' as const };
  await assert.rejects(fetchDevicePage(query, undefined, async () => Response.json({ error: 'Backend access is locked.' }, { status: 403 })), /locked/);
  for (const body of [null, {}, { ...result, pagination: undefined }, { ...result, devices: 'not-an-array' },
    { ...result, pendingCount: -1 }, { ...result, pagination: { ...result.pagination, totalPages: 100 } },
    { ...result, devices: [result.devices[0], result.devices[0]] }]) assert.throws(() => deviceListResponse(body));
});

test('device actions preserve approval blocking rename deletion and enforcement contracts', async () => {
  const actions: DeviceManagementAction[] = [{ action: 'approve', deviceId: id, durationDays: 0 }, { action: 'block', deviceId: id },
    { action: 'rename', deviceId: id, name: 'New synthetic name' }, { action: 'delete', deviceId: id }, { action: 'toggle_enforcement', mode: 'off' }];
  for (const action of actions) {
    let posted: unknown;
    const fetcher: typeof fetch = async (_url, init) => { assert.equal(init?.method, 'POST'); assert.equal(init?.credentials, 'include');
      posted = JSON.parse(String(init?.body)) as unknown; return Response.json({ ok: true }); };
    await postDeviceAction(action, fetcher);
    assert.deepEqual(posted, action);
  }
  await assert.rejects(postDeviceAction(actions[0], async () => Response.json({ ok: false })), /الخادم/);
  await assert.rejects(postDeviceAction(actions[0], async () => Response.json({ error: 'Not authorized.' }, { status: 403 })), /authorized/);
});
