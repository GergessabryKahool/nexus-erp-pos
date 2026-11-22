import { NextResponse } from 'next/server';
import { AuthorizationError, requireActor, type Actor } from '@/lib/server/auth';
import { query, transaction } from '@/lib/server/db';
import { assertSameOrigin, jsonError, readJsonObject } from '@/lib/server/http';
import { memoryCache } from '@/lib/server/memory-cache';

const defaults = {
  company: 'Nexus ERP POS', legalName: '', phone: '', email: '', address: '',
  receiptFooter: 'شكرًا لزيارتكم', systemMode: 'hybrid', currency: 'EGP',
  allowCredit: true, customerRequired: false, maxDiscount: 100,
  printAfterSale: false, holdSales: true, barcodeAutoFocus: true, tax: 14, allowNegativeStock: false,
};

const settingGroups = {
  identity: { permission: 'settings.identity', keys: ['company', 'legalName', 'phone', 'email', 'address'] },
  tax: { permission: 'settings.tax', keys: ['tax'] },
  sales: { permission: 'settings.sales', keys: ['maxDiscount', 'allowCredit', 'customerRequired'] },
  receipts: { permission: 'settings.receipts', keys: ['receiptFooter', 'printAfterSale'] },
  operations: { permission: 'settings.operations', keys: ['systemMode', 'holdSales', 'barcodeAutoFocus'] },
  inventory: { permission: 'settings.inventory', keys: ['allowNegativeStock'] },
} as const;

type GroupName = keyof typeof settingGroups;

function capabilitiesFor(actor: Actor): Record<GroupName, boolean> {
  return Object.fromEntries(Object.entries(settingGroups).map(([group, config]) => [
    group,
    actor.permissions.includes('system.admin') || actor.permissions.includes(config.permission),
  ])) as Record<GroupName, boolean>;
}

export async function GET() {
  try {
    const actor = await requireActor();
    const stored = await memoryCache.getOrSet('settings:application', async () => {
      const row = (await query<{ value: Record<string, unknown> }>(
        "SELECT value FROM settings WHERE key='application' AND branch_id IS NULL"
      )).rows[0];
      return { ...defaults, ...(row?.value || {}) } as Record<string, unknown>;
    }, 60_000, 'settings');

    const capabilities = capabilitiesFor(actor);
    const visibleSettings: Record<string, unknown> = { currency: 'EGP' };
    for (const [group, config] of Object.entries(settingGroups) as [GroupName, (typeof settingGroups)[GroupName]][]) {
      if (capabilities[group]) for (const key of config.keys) visibleSettings[key] = stored[key];
    }
    return NextResponse.json({
      settings: visibleSettings,
      capabilities,
    });
  } catch (error) {
    return jsonError(error);
  }
}

function validateSetting(key: string, value: unknown) {
  const expected = defaults[key as keyof typeof defaults];
  if (typeof value !== typeof expected) throw new Error(`VALIDATION:Invalid setting: ${key}`);
  if (typeof value === 'string' && value.length > 1000) throw new Error('VALIDATION:Setting text is too long.');
  if ((key === 'tax' || key === 'maxDiscount') && (!Number.isFinite(value) || Number(value) < 0 || Number(value) > 100)) {
    throw new Error('VALIDATION:Percentages must be between 0 and 100.');
  }
  if (key === 'systemMode' && !['retail', 'restaurant', 'hybrid'].includes(String(value))) {
    throw new Error('VALIDATION:Choose a supported system mode.');
  }
  if (key === 'email' && value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value))) {
    throw new Error('VALIDATION:Enter a valid email address.');
  }
}

export async function PUT(request: Request) {
  try {
    const actor = await requireActor();
    assertSameOrigin(request);
    const body = await readJsonObject(request);
    const capabilities = capabilitiesFor(actor);
    if (!Object.values(capabilities).some(Boolean)) throw new AuthorizationError('You do not have permission to update site settings.');

    const allowedKeys = new Set(Object.keys(defaults));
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
        "SELECT value FROM settings WHERE key='application' AND branch_id IS NULL FOR UPDATE"
      )).rows[0];
      const current = { ...defaults, ...(currentRow?.value || {}) } as Record<string, unknown>;
      const next = { ...current };

      for (const [group, config] of Object.entries(settingGroups) as [GroupName, (typeof settingGroups)[GroupName]][]) {
        if (!capabilities[group]) continue;
        for (const key of config.keys) {
          if (!Object.hasOwn(body, key)) continue;
          const input = body[key];
          validateSetting(key, input);
          if (current[key] !== input) changed[key] = input;
          next[key] = input;
        }
      }

      if (Object.keys(changed).length === 0) return;
      await client.query(
        "INSERT INTO settings(key,value,updated_by) VALUES('application',$1,$2) ON CONFLICT(branch_id,key) DO UPDATE SET value=EXCLUDED.value,updated_by=EXCLUDED.updated_by,updated_at=now()",
        [JSON.stringify(next), actor.id]
      );
      await client.query(
        "INSERT INTO audit_logs(user_id,action,entity_type,before_data,after_data) VALUES($1,'APPLICATION_SETTINGS_UPDATED','settings',$2,$3)",
        [actor.id, JSON.stringify(Object.fromEntries(Object.keys(changed).map(key => [key, current[key]]))), JSON.stringify(changed)]
      );
    });

    memoryCache.invalidateTag('settings');
    memoryCache.invalidateTag('system');

    return NextResponse.json({ ok: true, changed: Object.keys(changed) });
  } catch (error) {
    return jsonError(error);
  }
}
