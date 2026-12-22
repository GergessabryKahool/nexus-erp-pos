import { NextResponse } from 'next/server';
import { AuthorizationError, requireActor, type Actor } from '@/lib/server/auth';
import { transaction } from '@/lib/server/db';
import { assertSameOrigin, jsonError, readJsonObject } from '@/lib/server/http';
import { memoryCache } from '@/lib/server/memory-cache';
import {
  APPLICATION_SETTING_DEFAULTS,
  APPLICATION_SETTING_GROUPS,
  getApplicationSettings,
  validateApplicationSetting,
  type SettingGroupName,
} from '@/lib/server/application-settings';

function capabilitiesFor(actor: Actor): Record<SettingGroupName, boolean> {
  const isAdmin = actor.permissions.includes('system.admin');
  return Object.fromEntries(
    Object.entries(APPLICATION_SETTING_GROUPS).map(([group, config]) => [
      group,
      config.adminOnly ? isAdmin : (isAdmin || actor.permissions.includes(config.permission)),
    ]),
  ) as Record<SettingGroupName, boolean>;
}

export async function GET() {
  try {
    const actor = await requireActor();
    const stored = await getApplicationSettings() as Record<string, unknown>;
    const capabilities = capabilitiesFor(actor);
    const visibleSettings: Record<string, unknown> = { currency: 'EGP' };

    for (const [group, config] of Object.entries(APPLICATION_SETTING_GROUPS) as [
      SettingGroupName,
      (typeof APPLICATION_SETTING_GROUPS)[SettingGroupName],
    ][]) {
      if (capabilities[group]) {
        for (const key of config.keys) {
          visibleSettings[key] = stored[key];
        }
      }
    }

    return NextResponse.json({
      settings: visibleSettings,
      capabilities,
    });
  } catch (error) {
    return jsonError(error);
  }
}

export async function PUT(request: Request) {
  try {
    const actor = await requireActor();
    assertSameOrigin(request);
    const body = await readJsonObject(request);
    const capabilities = capabilitiesFor(actor);
    if (!Object.values(capabilities).some(Boolean)) {
      throw new AuthorizationError('You do not have permission to update site settings.');
    }

    const allowedKeys = new Set(Object.keys(APPLICATION_SETTING_DEFAULTS));
    for (const key of Object.keys(body)) {
      if (!allowedKeys.has(key)) throw new Error(`VALIDATION:Unknown setting: ${key}`);
    }
    if (body.currency !== undefined && body.currency !== 'EGP') {
      throw new Error('VALIDATION:EGP is the only supported currency.');
    }

    const changed: Record<string, unknown> = {};
    await transaction(async client => {
      await client.query("SELECT pg_advisory_xact_lock(hashtext('settings.application'))");
      const currentRow = (await client.query<{ value: Record<string, unknown> }>(
        "SELECT value FROM settings WHERE key='application' AND branch_id IS NULL FOR UPDATE",
      )).rows[0];
      const current = { ...APPLICATION_SETTING_DEFAULTS, ...(currentRow?.value || {}) } as Record<string, unknown>;
      const next = { ...current };

      for (const [group, config] of Object.entries(APPLICATION_SETTING_GROUPS) as [
        SettingGroupName,
        (typeof APPLICATION_SETTING_GROUPS)[SettingGroupName],
      ][]) {
        if (!capabilities[group]) continue;
        for (const key of config.keys) {
          if (!Object.hasOwn(body, key)) continue;
          const input = body[key];
          validateApplicationSetting(key, input);
          if (current[key] !== input) changed[key] = input;
          next[key] = input;
        }
      }

      if (Object.keys(changed).length === 0) return;
      await client.query(
        `INSERT INTO settings(key,value,updated_by)
         VALUES('application',$1,$2)
         ON CONFLICT(branch_id,key) DO UPDATE
         SET value=EXCLUDED.value,updated_by=EXCLUDED.updated_by,updated_at=now()`,
        [JSON.stringify(next), actor.id],
      );
      await client.query(
        `INSERT INTO audit_logs(user_id,action,entity_type,before_data,after_data)
         VALUES($1,'APPLICATION_SETTINGS_UPDATED','settings',$2,$3)`,
        [
          actor.id,
          JSON.stringify(Object.fromEntries(Object.keys(changed).map(key => [key, current[key]]))),
          JSON.stringify(changed),
        ],
      );
    });

    memoryCache.invalidateTag('settings');
    memoryCache.invalidateTag('system');

    return NextResponse.json({ ok: true, changed: Object.keys(changed) });
  } catch (error) {
    return jsonError(error);
  }
}
