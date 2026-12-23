'use client';

import type { DeviceLicenseState, PreLoginLicenseState } from '@/components/prelogin-license';
import { getDeviceIdentity } from '@/lib/client/device-fingerprint';

export type PreLoginGateResult =
  | { ok: false; error: string }
  | {
      ok: true;
      blockedBy: 'license' | 'device' | null;
      license: PreLoginLicenseState;
      device: DeviceLicenseState | null;
    };

export async function checkPreLoginAccess(
  fetcher: typeof fetch = fetch,
  identityProvider = getDeviceIdentity,
): Promise<PreLoginGateResult> {
  let license: PreLoginLicenseState;
  try {
    const response = await fetcher('/api/license', { cache: 'no-store' });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      return {
        ok: false,
        error: typeof payload?.error === 'string' && payload.error ? payload.error : 'تعذر التحقق من ترخيص الموقع.',
      };
    }
    license = payload as PreLoginLicenseState;
  } catch (cause) {
    return {
      ok: false,
      error: cause instanceof Error ? cause.message : 'تعذر التحقق من ترخيص الموقع.',
    };
  }

  if (license.enforcement === 'required' && license.status !== 'active') {
    return { ok: true, blockedBy: 'license', license, device: null };
  }

  try {
    const devIdent = identityProvider();
    const devRes = await fetcher('/api/device/status', {
      method: 'POST',
      credentials: 'include',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(devIdent),
    });
    const devPayload = await devRes.json().catch(() => ({}));
    if (!devRes.ok) {
      return {
        ok: false,
        error: typeof devPayload?.error === 'string' && devPayload.error ? devPayload.error : 'تعذر التحقق من اعتماد هذا الجهاز.',
      };
    }
    const rawDevice = devPayload as DeviceLicenseState;
    const device: DeviceLicenseState = {
      ...rawDevice,
      device: {
        ...rawDevice.device,
        deviceName: rawDevice.device?.deviceName || devIdent.deviceName,
      },
    };
    if (device.enforcement === 'required' && !device.authorized) {
      return { ok: true, blockedBy: 'device', license, device };
    }
    return { ok: true, blockedBy: null, license, device };
  } catch (cause) {
    return {
      ok: false,
      error: cause instanceof Error ? cause.message : 'تعذر التحقق من اعتماد هذا الجهاز.',
    };
  }
}
