import { NextResponse } from 'next/server';
import { backendAccessState, AuthorizationError, requireActor } from '@/lib/server/auth';
import { assertSameOrigin, jsonError, readJsonObject } from '@/lib/server/http';
import {
  approveDevice,
  blockDevice,
  deleteDevice,
  listAuthorizedDevices,
  setDeviceEnforcement,
  updateDeviceName,
} from '@/lib/security/device-license';

async function requireAdmin() {
  const actor = await requireActor({ allowUnlicensed: true });
  if (!actor.permissions.includes('system.admin')) {
    throw new AuthorizationError('يجب أن تكون مسؤول نظام لإدارة تراخيص الأجهزة.');
  }
  const access = await backendAccessState(actor);
  if (!access.unlocked) {
    throw new AuthorizationError('يجب إلغاء قفل لوحة الباك إند أولاً.');
  }
  return actor;
}

export async function GET(request: Request) {
  try {
    await requireAdmin();
    const data = await listAuthorizedDevices(new URL(request.url).searchParams);
    return NextResponse.json(data, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    const actor = await requireAdmin();
    assertSameOrigin(request);
    const body = await readJsonObject(request);

    if (body.action === 'approve') {
      const deviceId = typeof body.deviceId === 'string' ? body.deviceId : '';
      if (body.durationDays !== undefined && typeof body.durationDays !== 'number') {
        throw new Error('VALIDATION:Device duration must be a number.');
      }
      const durationDays = typeof body.durationDays === 'number' ? body.durationDays : 365;
      const device = await approveDevice({ deviceId, durationDays, actorId: actor.id });
      return NextResponse.json({ ok: true, device }, { headers: { 'Cache-Control': 'no-store' } });
    }

    if (body.action === 'block') {
      const deviceId = typeof body.deviceId === 'string' ? body.deviceId : '';
      await blockDevice(deviceId, actor.id);
      return NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
    }

    if (body.action === 'delete') {
      const deviceId = typeof body.deviceId === 'string' ? body.deviceId : '';
      await deleteDevice(deviceId, actor.id);
      return NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
    }

    if (body.action === 'rename') {
      const deviceId = typeof body.deviceId === 'string' ? body.deviceId : '';
      const name = typeof body.name === 'string' ? body.name : '';
      await updateDeviceName(deviceId, name, actor.id);
      return NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
    }

    if (body.action === 'toggle_enforcement') {
      if (body.mode !== undefined && body.mode !== 'off' && body.mode !== 'required') {
        throw new Error('VALIDATION:Device enforcement mode must be off or required.');
      }
      const mode = body.mode === 'off' ? 'off' : 'required';
      await setDeviceEnforcement(mode, actor.id);
      return NextResponse.json({ ok: true, mode }, { headers: { 'Cache-Control': 'no-store' } });
    }

    return NextResponse.json({ error: 'إجراء غير مدعوم.' }, { status: 400 });
  } catch (error) {
    return jsonError(error);
  }
}
