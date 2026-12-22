import { readJsonObject } from '@/lib/server/http';
import { NextResponse } from 'next/server';
import { query, transaction } from '@/lib/server/db';
import { AuthorizationError, requireBackendPermission } from '@/lib/server/auth';
import { assertSameOrigin, jsonError } from '@/lib/server/http';

import { getPublicBrandingSafe } from '@/lib/server/branding';
import { memoryCache } from '@/lib/server/memory-cache';

type MaintenanceSetting = { enabled: boolean; message: string };

const defaultSetting: MaintenanceSetting = {
  enabled: false,
  message: 'الموقع تحت الصيانة مؤقتًا. سنعود للعمل قريبًا.'
};

export async function GET() {
  try {
    const data = await memoryCache.getOrSet('system:status', async () => {
      const [maintenanceResult, branding] = await Promise.all([
        query<{ value: MaintenanceSetting }>(
          `SELECT value FROM settings WHERE branch_id IS NULL AND key = 'maintenance_mode' LIMIT 1`
        ),
        getPublicBrandingSafe(),
      ]);
      const maintenance = maintenanceResult.rows[0]?.value ?? defaultSetting;
      const rawCompany = (branding.company || '').trim();
      const systemName = !rawCompany || /^(zain(\s+pos)?|زين)$/i.test(rawCompany) ? 'نيكسوس' : rawCompany;
      return {
        ...maintenance,
        systemName,
        logoUrl: branding.logoUrl,
        faviconUrl: branding.faviconUrl,
        brandTagline: branding.brandTagline,
        showLogoOnLogin: branding.showLogoOnLogin,
        allowSelfRegistration: branding.allowSelfRegistration,
      };
    }, 30_000, 'system');

    return NextResponse.json(data, {
      headers: {
        'Cache-Control': 'public, max-age=5, stale-while-revalidate=15'
      }
    });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    const actor = await requireBackendPermission('backend.maintenance');
    if (actor.branchId) throw new AuthorizationError('Only global administrators can update maintenance mode.');
    assertSameOrigin(request);
    const body = await readJsonObject(request) as Partial<MaintenanceSetting>;
    const enabled = body.enabled === true;
    const message = typeof body.message === 'string' && body.message.trim()
      ? body.message.trim().slice(0, 240)
      : defaultSetting.message;

    await transaction(async client => {
      await client.query(`
        INSERT INTO settings (branch_id, key, value, updated_by, updated_at)
        VALUES (NULL, 'maintenance_mode', $1::jsonb, $2, now())
        ON CONFLICT (branch_id, key) DO UPDATE
        SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()
      `, [JSON.stringify({ enabled, message }), actor.id]);
      await client.query(`
        INSERT INTO audit_logs (user_id, action, entity_type, after_data)
        VALUES ($1, 'MAINTENANCE_MODE_UPDATED', 'system', $2::jsonb)
      `, [actor.id, JSON.stringify({ enabled, message })]);
    });
    memoryCache.invalidateTag('system');

    return NextResponse.json({ enabled, message });
  } catch (error) {
    return jsonError(error);
  }
}
