import { query, transaction } from '@/lib/server/db';
import { authString, deviceFingerprintValue } from '@/lib/security/auth-input';
import type { AuthorizedDevice, DeviceStatus, DeviceListResult } from '@/lib/security/device-license-types';
import { parseDeviceListQuery, devicePagination } from '@/lib/security/device-list-input';
import { authorizedDevicePage, authorizedDeviceDto } from '@/lib/security/device-license-repository';

function deviceIdValue(value: string): string {
  if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/iu.test(value)) throw new Error('VALIDATION:معرّف الجهاز غير صحيح.');
  return value;
}

export type { AuthorizedDevice, DeviceStatus } from '@/lib/security/device-license-types';
export type DeviceStatusResult = {
  authorized: boolean;
  status: DeviceStatus;
  enforcement: 'off' | 'required';
  device: {
    deviceFingerprint: string;
    deviceName: string;
    expiresAt: string | null;
  };
};

export async function getDeviceEnforcement(): Promise<'off' | 'required'> {
  try {
    const res = await query<{ device_enforcement: string | null }>(
      'SELECT device_enforcement FROM app_license_state WHERE singleton=true LIMIT 1'
    );
    return res.rows[0]?.device_enforcement === 'off' ? 'off' : 'required';
  } catch {
    return 'required';
  }
}

export async function setDeviceEnforcement(mode: 'off' | 'required', actorId: string | null): Promise<void> {
  if (!['off', 'required'].includes(mode)) throw new Error('VALIDATION:وضع اعتماد الأجهزة غير صحيح.');
  await transaction(async client => {
    await client.query(
      'UPDATE app_license_state SET device_enforcement = $1, updated_at = now() WHERE singleton = true',
      [mode]
    );
    await client.query(
      `INSERT INTO audit_logs (user_id, action, entity_type, entity_id, after_data)
       VALUES ($1, 'DEVICE_ENFORCEMENT_TOGGLED', 'system_setting', NULL, jsonb_build_object('setting', 'device_enforcement', 'mode', $2::text))`,
      [actorId, mode]
    );
  });
}

function sanitizeFingerprint(input: unknown): string {
  const fingerprint = deviceFingerprintValue(input);
  if (!fingerprint) throw new Error('VALIDATION:بصمة الجهاز مطلوبة.');
  return fingerprint;
}

export async function getOrRegisterDeviceStatus(params: {
  fingerprint: string;
  browser?: string;
  os?: string;
  ipAddress?: string;
  deviceName?: string;
  authenticated?: boolean;
}): Promise<DeviceStatusResult> {
  const fingerprint = sanitizeFingerprint(params.fingerprint);
  const authenticated = Boolean(params.authenticated);
  const browser = params.browser === undefined ? undefined : authString(params.browser, 'Browser', 50);
  const os = params.os === undefined ? undefined : authString(params.os, 'Operating system', 50);
  const name = params.deviceName === undefined ? undefined : authString(params.deviceName, 'Device name', 100);
  const enforcement = await getDeviceEnforcement();

  // Look up existing device
  const existing = await query<{
    id: string;
    device_fingerprint: string;
    device_name: string;
    status: DeviceStatus;
    expires_at: Date | null;
  }>(
    'SELECT id, device_fingerprint, device_name, status, expires_at FROM authorized_devices WHERE device_fingerprint = $1',
    [fingerprint]
  );

  let row = existing.rows[0];

  // Do not let unauthenticated visitors populate or mutate authorized_devices when enforcement is off.
  if (enforcement === 'off' && !authenticated) {
    const derivedStatus: DeviceStatus = row
      ? (row.status === 'active' && row.expires_at && new Date(row.expires_at).getTime() <= Date.now() ? 'expired' : row.status)
      : 'active';
    return {
      authorized: true,
      status: derivedStatus,
      enforcement,
      device: {
        deviceFingerprint: fingerprint,
        deviceName: '',
        expiresAt: null,
      },
    };
  }

  if (!row) {
    const defaultName = name || `جهاز جديد (${browser || 'متصفح'} - ${os || 'نظام'})`;
    const pendingLimit = authenticated ? 500 : 50;
    const pendingCount = Number((await query<{ count: string }>("SELECT COUNT(*)::text AS count FROM authorized_devices WHERE status = 'pending'")).rows[0]?.count || 0);
    if (pendingCount >= pendingLimit) {
      return {
        authorized: enforcement === 'off',
        status: 'pending',
        enforcement,
        device: { deviceFingerprint: fingerprint, deviceName: authenticated ? defaultName.slice(0, 100) : '', expiresAt: null },
      };
    }
    const insertRes = await query<{
      id: string;
      device_fingerprint: string;
      device_name: string;
      status: DeviceStatus;
      expires_at: Date | null;
    }>(
      `INSERT INTO authorized_devices (device_fingerprint, device_name, browser, os, ip_address, status)
       VALUES ($1, $2, $3, $4, $5, 'pending')
       ON CONFLICT(device_fingerprint) DO UPDATE SET last_seen_at=now()
       RETURNING id, device_fingerprint, device_name, status, expires_at`,
      [
        fingerprint,
        defaultName.slice(0, 100),
        browser || null,
        os || null,
        params.ipAddress ? params.ipAddress.slice(0, 100) : null,
      ]
    );
    row = insertRes.rows[0];
  } else if (authenticated) {
    // Only authenticated sessions may refresh metadata on an already registered device.
    await query(
      `UPDATE authorized_devices
       SET last_seen_at = now(),
           ip_address = COALESCE($2, ip_address),
           browser = COALESCE($3, browser),
           os = COALESCE($4, os)
       WHERE id = $1`,
      [row.id, params.ipAddress || null, browser || null, os || null]
    );
  }

  // Migration 030 stores pending/active/blocked only. Expiration is a derived
  // state, so checking an expired device must never write an invalid DB enum.
  if (row.status === 'active' && row.expires_at && new Date(row.expires_at).getTime() <= Date.now()) row.status = 'expired';

  const isAuthorized = enforcement === 'off' || row.status === 'active';

  return {
    authorized: isAuthorized,
    status: row.status,
    enforcement,
    device: {
      deviceFingerprint: row.device_fingerprint,
      deviceName: authenticated ? row.device_name : '',
      expiresAt: authenticated && row.expires_at ? new Date(row.expires_at).toISOString() : null,
    },
  };
}

export async function listAuthorizedDevices(params = new URLSearchParams()): Promise<DeviceListResult> {
  const input = parseDeviceListQuery(params);
  const [enforcement, page] = await Promise.all([getDeviceEnforcement(), authorizedDevicePage(input)]);
  return { devices: page.devices, enforcement, pendingCount: page.pendingCount, registeredCount: page.registeredCount,
    pagination: devicePagination(input, page.totalCount) };
}

export async function approveDevice(params: {
  deviceId: string;
  durationDays: number;
  actorId: string | null;
}): Promise<AuthorizedDevice> {
  const { deviceId, durationDays, actorId } = params;
  deviceIdValue(deviceId);
  if (!Number.isSafeInteger(durationDays) || durationDays < 0 || durationDays > 36500) throw new Error('VALIDATION:مدة اعتماد الجهاز غير صحيحة.');

  const expiresAt = durationDays > 0 ? new Date(Date.now() + durationDays * 86_400_000) : null;

  return transaction(async client => {
    const updateRes = await client.query<{
      id: string;
      device_fingerprint: string;
      device_name: string;
      browser: string | null;
      os: string | null;
      ip_address: string | null;
      status: DeviceStatus;
      duration_days: number;
      activated_at: Date | null;
      expires_at: Date | null;
      last_seen_at: Date;
      created_at: Date;
      updated_at: Date;
    }>(
      `UPDATE authorized_devices
       SET status = 'active',
           duration_days = $2,
           activated_at = now(),
           expires_at = $3,
           updated_at = now()
       WHERE id = $1
       RETURNING *`,
      [deviceId, durationDays, expiresAt]
    );

    const row = updateRes.rows[0];
    if (!row) throw new Error('VALIDATION:الجهاز غير موجود.');

    await client.query(
      `INSERT INTO audit_logs (user_id, action, entity_type, entity_id, after_data)
       VALUES ($1, 'DEVICE_ACTIVATED', 'device', $2, jsonb_build_object(
         'deviceName', $3::text,
         'fingerprint', $4::text,
         'durationDays', $5::int,
         'expiresAt', $6::text
       ))`,
      [
        actorId,
        deviceId,
        row.device_name,
        row.device_fingerprint,
        durationDays,
        expiresAt ? expiresAt.toISOString() : 'lifetime',
      ]
    );

    return authorizedDeviceDto(row);
  });
}

export async function blockDevice(deviceId: string, actorId: string | null): Promise<void> {
  deviceIdValue(deviceId);
  await transaction(async client => {
    const res = await client.query(
      `UPDATE authorized_devices SET status = 'blocked', updated_at = now() WHERE id = $1 RETURNING device_name, device_fingerprint`,
      [deviceId]
    );
    if (res.rowCount === 0) throw new Error('VALIDATION:الجهاز غير موجود.');
    await client.query(
      `INSERT INTO audit_logs (user_id, action, entity_type, entity_id, after_data)
       VALUES ($1, 'DEVICE_BLOCKED', 'device', $2, jsonb_build_object('name', $3::text))`,
      [actorId, deviceId, res.rows[0]?.device_name]
    );
  });
}

export async function deleteDevice(deviceId: string, actorId: string | null): Promise<void> {
  deviceIdValue(deviceId);
  await transaction(async client => {
    const res = await client.query(
      `DELETE FROM authorized_devices WHERE id = $1 RETURNING device_name, device_fingerprint`,
      [deviceId]
    );
    if (res.rowCount === 0) throw new Error('VALIDATION:الجهاز غير موجود.');
    await client.query(
      `INSERT INTO audit_logs (user_id, action, entity_type, entity_id, after_data)
       VALUES ($1, 'DEVICE_DELETED', 'device', $2, jsonb_build_object('name', $3::text))`,
      [actorId, deviceId, res.rows[0]?.device_name]
    );
  });
}

export async function updateDeviceName(deviceId: string, name: string, actorId: string | null): Promise<void> {
  deviceIdValue(deviceId);
  const trimmed = authString(name, 'Device name', 100);
  await transaction(async client => {
    const updated = await client.query('UPDATE authorized_devices SET device_name=$2,updated_at=now() WHERE id=$1 RETURNING id', [deviceId, trimmed]);
    if (updated.rowCount !== 1) throw new Error('VALIDATION:الجهاز غير موجود.');
    await client.query(
      `INSERT INTO audit_logs(user_id,action,entity_type,entity_id,after_data)
       VALUES($1,'DEVICE_RENAMED','device',$2,jsonb_build_object('name',$3::text))`, [actorId, deviceId, trimmed],
    );
  });
}
