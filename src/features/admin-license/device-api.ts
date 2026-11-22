import type { AuthorizedDevice, DeviceListQuery, DeviceListResult, DeviceManagementAction } from '@/lib/security/device-license-types';
import { deviceListSearch, deviceListStatuses, devicePagination } from '@/lib/security/device-list-input';

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('تعذر قراءة بيانات الأجهزة من الخادم.');
  return value as Record<string, unknown>;
}
function number(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) throw new Error('تعذر قراءة أعداد الأجهزة من الخادم.');
  return value;
}
function string(value: unknown): string {
  if (typeof value !== 'string') throw new Error('تعذر قراءة بيانات الجهاز.');
  return value;
}
const nullableString = (value: unknown): string | null => value === null ? null : string(value);

function device(value: unknown): AuthorizedDevice {
  const row = record(value);
  const status = deviceListStatuses.find(item => item !== 'all' && item === row.status);
  if (!status || status === 'all') throw new Error('تعذر قراءة حالة الجهاز.');
  return { id: string(row.id), deviceFingerprint: string(row.deviceFingerprint), deviceName: string(row.deviceName),
    browser: nullableString(row.browser), os: nullableString(row.os), ipAddress: nullableString(row.ipAddress), status,
    durationDays: number(row.durationDays), activatedAt: nullableString(row.activatedAt), expiresAt: nullableString(row.expiresAt),
    lastSeenAt: string(row.lastSeenAt), createdAt: string(row.createdAt), updatedAt: string(row.updatedAt),
    lastUserUsername: row.lastUserUsername ? string(row.lastUserUsername) : null,
    lastUserDisplayName: row.lastUserDisplayName ? string(row.lastUserDisplayName) : null,
    lastUserRole: row.lastUserRole ? string(row.lastUserRole) : null };
}

export function deviceListResponse(value: unknown): DeviceListResult {
  const body = record(value);
  const page = record(body.pagination);
  const status = deviceListStatuses.find(item => item === page.status);
  if (!status || body.enforcement !== 'off' && body.enforcement !== 'required') throw new Error('تعذر قراءة إعدادات الأجهزة.');
  const query = { page: number(page.page), limit: number(page.limit), status };
  if (query.page < 1 || query.page > 10_000 || query.limit < 1 || query.limit > 100 || !Array.isArray(body.devices) || body.devices.length > query.limit) throw new Error('تعذر قراءة صفحة الأجهزة.');
  const pagination = devicePagination(query, number(page.totalCount));
  if (page.totalPages !== pagination.totalPages || page.hasNextPage !== pagination.hasNextPage || page.hasPreviousPage !== pagination.hasPreviousPage) throw new Error('تعذر قراءة عدد صفحات الأجهزة.');
  return { devices: body.devices.map(device), enforcement: body.enforcement, pendingCount: number(body.pendingCount),
    registeredCount: number(body.registeredCount), pagination };
}

async function payload(response: Response): Promise<unknown> {
  const value: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message = value && typeof value === 'object' && 'error' in value ? value.error : null;
    throw new Error(typeof message === 'string' && message.length <= 1000 ? message : 'تعذر تنفيذ طلب الأجهزة.');
  }
  return value;
}

export async function fetchDevicePage(query: DeviceListQuery, signal?: AbortSignal, fetcher: typeof fetch = fetch): Promise<DeviceListResult> {
  return deviceListResponse(await payload(await fetcher(`/api/admin/devices?${deviceListSearch(query)}`,
    { credentials: 'include', cache: 'no-store', signal })));
}

export async function postDeviceAction(action: DeviceManagementAction, fetcher: typeof fetch = fetch): Promise<void> {
  const result = record(await payload(await fetcher('/api/admin/devices', { method: 'POST', credentials: 'include',
    headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(action) })));
  if (result.ok !== true) throw new Error('لم يؤكد الخادم حفظ تعديل الجهاز.');
}
