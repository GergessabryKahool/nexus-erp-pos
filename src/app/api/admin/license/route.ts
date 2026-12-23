import { createHash } from 'node:crypto';
import { NextResponse } from 'next/server';
import { backendAccessState, AuthorizationError, requireActor } from '@/lib/server/auth';
import { assertSameOrigin, jsonError, readJsonObject } from '@/lib/server/http';
import { transaction } from '@/lib/server/db';
import { consumeRequestQuota } from '@/lib/server/request-rate-limit';
import {
  currentLicenseState,
  invalidateLicenseCache,
  issueLicenseCode,
  setLicenseEnforcement,
} from '@/lib/security/license';
import { activateLicenseCode } from '@/lib/security/license-activation';
import { enumValue, strictFields } from '@/lib/domain/request-validation';

async function requireLicenseAdministrator() {
  const actor = await requireActor({ allowUnlicensed: true });
  if (!actor.permissions.includes('system.admin')) {
    throw new AuthorizationError('Only a system administrator can manage activation.');
  }
  const access = await backendAccessState(actor);
  if (!access.unlocked) {
    throw new AuthorizationError('Unlock the backend before managing activation.');
  }
  return actor;
}

export async function GET() {
  try {
    await requireLicenseAdministrator();
    const state = await currentLicenseState();
    return NextResponse.json(state, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    const actor = await requireLicenseAdministrator();
    assertSameOrigin(request);
    const body = await readJsonObject(request,16_384);
    const action=enumValue(body.action,['quick_activate','generate','set_enforcement','activate','clear'],'License action');
    const fields:Record<typeof action,readonly string[]>={quick_activate:['action','durationDays'],generate:['action','fingerprint','durationDays'],set_enforcement:['action','enforcement'],activate:['action','code'],clear:['action']};
    strictFields(body,fields[action]);
    if((action==='quick_activate'||action==='generate')&&body.durationDays!==undefined&&
       (typeof body.durationDays!=='number'||!Number.isSafeInteger(body.durationDays)||body.durationDays<1||body.durationDays>36500))throw new Error('VALIDATION:License duration must be an integer between 1 and 36500 days.');

    // 1. Quick One-Click Activation
    if (body.action === 'quick_activate') {
      const quota = await consumeRequestQuota('license.quick_activate', actor.id, 10, 15 * 60_000);
      if (!quota.allowed) {
        return NextResponse.json(
          { error: 'محاولات التفعيل كثيرة. انتظر قليلاً ثم حاول مرة أخرى.' },
          { status: 429, headers: { 'Cache-Control': 'no-store' } }
        );
      }

      const state = await currentLicenseState();
      if (!state.fingerprint) {
        return NextResponse.json(
          { error: 'تعذر تحديد بصمة التثبيت لهذا الخادم.' },
          { status: 400, headers: { 'Cache-Control': 'no-store' } }
        );
      }

      const days = typeof body.durationDays === 'number' && body.durationDays > 0 ? body.durationDays : 365;
      const code = await issueLicenseCode(state.fingerprint, days);
      try {
        const updated = await activateLicenseCode(code, actor.id, 'admin');
        return NextResponse.json(updated, { headers: { 'Cache-Control': 'no-store' } });
      } catch (cause) {
        if (cause instanceof Error && cause.message.startsWith('VALIDATION:')) {
          return NextResponse.json(
            { error: 'تعذر التحقق من الكود المولّد تلقائياً: المفتاح الخاص LICENSE_PRIVATE_KEY_PEM لا يطابق المفتاح العام LICENSE_PUBLIC_KEY_PEM على الخادم.' },
            { status: 500, headers: { 'Cache-Control': 'no-store' } }
          );
        }
        throw cause;
      }
    }

    // 2. Generate a License Code for a Fingerprint
    if (body.action === 'generate') {
      const quota = await consumeRequestQuota('license.generate', actor.id, 20, 15 * 60_000);
      if (!quota.allowed) {
        return NextResponse.json(
          { error: 'محاولات إصدار الأكواد كثيرة. انتظر قليلاً ثم حاول مرة أخرى.' },
          { status: 429, headers: { 'Cache-Control': 'no-store' } }
        );
      }

      const fingerprint = typeof body.fingerprint === 'string' ? body.fingerprint.trim() : '';
      if (!fingerprint) {
        return NextResponse.json(
          { error: 'يرجى إدخال بصمة التثبيت المراد إصدار الكود لها.' },
          { status: 400, headers: { 'Cache-Control': 'no-store' } }
        );
      }

      const days = typeof body.durationDays === 'number' && body.durationDays > 0 ? body.durationDays : 365;
      const code = await issueLicenseCode(fingerprint, days);
      await transaction(async client => {
        await client.query(
          `INSERT INTO audit_logs(user_id,action,entity_type,after_data)
           VALUES($1,'LICENSE_GENERATED','system_license',$2::jsonb)`,
          [
            actor.id,
            JSON.stringify({
              fingerprint,
              durationDays: days,
              codeHash: createHash('sha256').update(code).digest('hex'),
            }),
          ],
        );
      });
      return NextResponse.json({ code, fingerprint, durationDays: days }, { headers: { 'Cache-Control': 'no-store' } });
    }

    // 3. Toggle License Enforcement (Required vs Off)
    if (body.action === 'set_enforcement') {
      const mode = enumValue(body.enforcement,['required','off'],'License enforcement');
      const updated = await setLicenseEnforcement(mode, actor.id);
      return NextResponse.json(updated, { headers: { 'Cache-Control': 'no-store' } });
    }

    // 4. Manual Activation with Code
    if (body.action === 'activate') {
      const quota = await consumeRequestQuota('license.activation', actor.id, 10, 15 * 60_000);
      if (!quota.allowed) {
        return NextResponse.json(
          { error: 'محاولات التفعيل كثيرة. انتظر 15 دقيقة ثم حاول مرة أخرى.' },
          { status: 429, headers: { 'Cache-Control': 'no-store' } }
        );
      }
      return NextResponse.json(await activateLicenseCode(body.code, actor.id, 'admin'), {
        headers: { 'Cache-Control': 'no-store' },
      });
    }

    // 5. Clear Activation
    if (body.action === 'clear') {
      const before = await currentLicenseState();
      await transaction(async client => {
        await client.query('SELECT singleton FROM app_license_state WHERE singleton=true FOR UPDATE');
        const current = (
          await client.query<{ activation_code: string | null }>(
            'SELECT activation_code FROM app_license_state WHERE singleton=true'
          )
        ).rows[0]?.activation_code;
        await client.query(
          'UPDATE app_license_state SET activation_code=NULL,updated_by=$1,activated_at=NULL,updated_at=now() WHERE singleton=true',
          [actor.id]
        );
        await client.query(
          `INSERT INTO audit_logs(user_id,action,entity_type,before_data,after_data)
           VALUES($1,'LICENSE_ACTIVATION_CLEARED','system_license',$2::jsonb,$3::jsonb)`,
          [
            actor.id,
            JSON.stringify({
              status: before.status,
              codeHash: current ? createHash('sha256').update(current).digest('hex') : null,
            }),
            JSON.stringify({ status: 'not_activated' }),
          ]
        );
      });
      invalidateLicenseCache();
      return NextResponse.json(await currentLicenseState(), { headers: { 'Cache-Control': 'no-store' } });
    }

    throw new Error('VALIDATION:إجراء تفعيل غير معروف.');
  } catch (error) {
    return jsonError(error);
  }
}
