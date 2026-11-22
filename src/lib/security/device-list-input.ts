import type { DeviceListQuery, DeviceListStatus, DevicePagination } from '@/lib/security/device-license-types';

export const deviceListStatuses = ['all', 'pending', 'active', 'blocked', 'expired'] as const;
export const defaultDeviceListQuery: Readonly<DeviceListQuery> = { page: 1, limit: 25, status: 'all' };

export function parseDeviceListQuery(params: URLSearchParams): DeviceListQuery {
  for (const key of params.keys()) {
    if (!['page', 'limit', 'status'].includes(key) || params.getAll(key).length !== 1) throw new Error('VALIDATION:Unknown or duplicate device query field.');
  }
  const integer = (key: string, fallback: number, max: number): number => {
    const raw = params.get(key);
    if (raw === null) return fallback;
    if (!/^[1-9]\d{0,4}$/.test(raw)) throw new Error('VALIDATION:Invalid device pagination.');
    const value = Number(raw);
    if (!Number.isSafeInteger(value) || value > max) throw new Error('VALIDATION:Device pagination is outside the allowed range.');
    return value;
  };
  const status = params.get('status') ?? defaultDeviceListQuery.status;
  if (!deviceListStatuses.some(value => value === status)) throw new Error('VALIDATION:Invalid device status filter.');
  return { page: integer('page', 1, 10_000), limit: integer('limit', 25, 100), status: status as DeviceListStatus };
}

export function devicePagination(query: DeviceListQuery, totalCount: number): DevicePagination {
  if (!Number.isSafeInteger(totalCount) || totalCount < 0) throw new Error('Invalid device count.');
  const totalPages = Math.max(1, Math.ceil(totalCount / query.limit));
  return { ...query, totalCount, totalPages, hasNextPage: query.page < totalPages, hasPreviousPage: query.page > 1 };
}

export function deviceListSearch(query: DeviceListQuery): string {
  return new URLSearchParams({ page: String(query.page), limit: String(query.limit), status: query.status }).toString();
}
