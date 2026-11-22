import { query } from '@/lib/server/db';
import type { AuthorizedDevice, DeviceListQuery, DeviceStatus } from '@/lib/security/device-license-types';

export interface AuthorizedDeviceRecord {
  id: string; device_fingerprint: string; device_name: string; browser: string | null; os: string | null;
  ip_address: string | null; status: DeviceStatus; duration_days: number; activated_at: Date | string | null;
  expires_at: Date | string | null; last_seen_at: Date | string; created_at: Date | string; updated_at: Date | string;
  last_user_username?: string | null; last_user_display_name?: string | null; last_user_role?: string | null;
}

const effectiveStatus = "CASE WHEN status='active' AND expires_at IS NOT NULL AND expires_at<=now() THEN 'expired' ELSE status END";

export function authorizedDeviceDto(row: AuthorizedDeviceRecord): AuthorizedDevice {
  return { id: row.id, deviceFingerprint: row.device_fingerprint, deviceName: row.device_name, browser: row.browser, os: row.os,
    ipAddress: row.ip_address, status: row.status === 'active' && row.expires_at && new Date(row.expires_at).getTime() <= Date.now() ? 'expired' : row.status,
    durationDays: row.duration_days, activatedAt: row.activated_at ? new Date(row.activated_at).toISOString() : null,
    expiresAt: row.expires_at ? new Date(row.expires_at).toISOString() : null, lastSeenAt: new Date(row.last_seen_at).toISOString(),
    createdAt: new Date(row.created_at).toISOString(), updatedAt: new Date(row.updated_at).toISOString(),
    lastUserUsername: row.last_user_username || null, lastUserDisplayName: row.last_user_display_name || null, lastUserRole: row.last_user_role || null };
}

export async function authorizedDevicePage(input: DeviceListQuery): Promise<{ devices: AuthorizedDevice[]; pendingCount: number; registeredCount: number; totalCount: number }> {
  const [page, stats] = await Promise.all([
    query<AuthorizedDeviceRecord>(`SELECT id,device_fingerprint,device_name,browser,os,ip_address,${effectiveStatus} AS status,
      duration_days,activated_at,expires_at,last_seen_at,created_at,updated_at,
      last_user_username,last_user_display_name,last_user_role FROM authorized_devices
      WHERE ($1::text='all' OR ${effectiveStatus}=$1)
      ORDER BY CASE WHEN status='pending' THEN 0 ELSE 1 END,last_seen_at DESC,id DESC LIMIT $2 OFFSET $3`,
    [input.status, input.limit, (input.page - 1) * input.limit]),
    query<{ pending_count: string; registered_count: string; total_count: string }>(`SELECT count(*) AS registered_count,
      count(*) FILTER (WHERE status='pending') AS pending_count,
      count(*) FILTER (WHERE $1::text='all' OR ${effectiveStatus}=$1) AS total_count FROM authorized_devices`, [input.status]),
  ]);
  const statsRow = stats.rows[0];
  if (!statsRow) throw new Error('Device counts are unavailable.');
  return { devices: page.rows.map(authorizedDeviceDto), pendingCount: Number(statsRow.pending_count), registeredCount: Number(statsRow.registered_count), totalCount: Number(statsRow.total_count) };
}
