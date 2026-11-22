import { NextResponse } from 'next/server';
import { assertSameOrigin, jsonError, readJsonObject } from '@/lib/server/http';
import { getOrRegisterDeviceStatus } from '@/lib/security/device-license';
import { consumeRequestQuota } from '@/lib/server/request-rate-limit';
import { trustedClientAddress } from '@/lib/security/trusted-client-address';
import { assertAuthFields, authString, deviceFingerprintValue } from '@/lib/security/auth-input';

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const clientAddress = trustedClientAddress(request.headers.get('x-forwarded-for'), process.env.TRUSTED_PROXY_HOPS);
    const body = await readJsonObject(request, 8 * 1024);
    assertAuthFields(body, ['fingerprint', 'browser', 'os', 'deviceName']);
    const fingerprint = deviceFingerprintValue(body.fingerprint);
    if (!fingerprint) throw new Error('VALIDATION:بصمة الجهاز مطلوبة.');

    // Rate limit: 60 checks per 10 minutes per fingerprint
    const quota = await consumeRequestQuota('device.status-check', `${clientAddress || 'unresolved'}:${fingerprint}`, 60, 10 * 60_000);
    const addressQuota = await consumeRequestQuota('device.status-address', clientAddress || 'unresolved', 120, 10 * 60_000);
    if (!quota.allowed || !addressQuota.allowed) {
      return NextResponse.json(
        { error: 'تكرار طلبات الفحص سريع جدًا. يرجى الانتظار دقيقة.' },
        { status: 429, headers: { 'Cache-Control': 'no-store', 'Retry-After': '600' } }
      );
    }

    const result = await getOrRegisterDeviceStatus({
      fingerprint,
      browser: body.browser === undefined ? undefined : authString(body.browser, 'Browser', 50),
      os: body.os === undefined ? undefined : authString(body.os, 'Operating system', 50),
      ipAddress: clientAddress || undefined,
      deviceName: body.deviceName === undefined ? undefined : authString(body.deviceName, 'Device name', 100),
    });

    return NextResponse.json(result, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return jsonError(error);
  }
}
