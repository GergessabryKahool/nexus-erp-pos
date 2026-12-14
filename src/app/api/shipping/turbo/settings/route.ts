import { NextResponse } from 'next/server';
import { requireActor } from '@/lib/server/auth';
import { assertSameOrigin, jsonError, readJsonObject } from '@/lib/server/http';
import { trustedForwardedValue } from '@/lib/security/trusted-client-address';
import { getTurboConfig, saveTurboConfig, turbo } from '@/lib/server/turbo';

export async function GET(request: Request) {
  try {
    const actor = await requireActor();
    if (!actor.permissions.includes('system.admin') && !actor.permissions.includes('settings.operations') && !actor.permissions.includes('online.dispatch')) {
      return NextResponse.json({ error: 'غير مصرح لك بالوصول لإعدادات الشحن.' }, { status: 403 });
    }

    const config = await getTurboConfig();
    let origin: string | null = null;
    const configuredBase = process.env.APP_BASE_URL?.trim();
    if (configuredBase) {
      try { origin = new URL(configuredBase).origin; } catch { origin = null; }
    }
    if (!origin) {
      const forwardedProto = trustedForwardedValue(request.headers.get('x-forwarded-proto'), process.env.TRUSTED_PROXY_HOPS)?.toLowerCase();
      const forwardedHost = trustedForwardedValue(request.headers.get('x-forwarded-host'), process.env.TRUSTED_PROXY_HOPS);
      if ((forwardedProto === 'http' || forwardedProto === 'https') && forwardedHost && !/[/?#\s\\@]/.test(forwardedHost)) {
        origin = `${forwardedProto}://${forwardedHost}`;
      }
    }
    const webhookUrl = `${origin || new URL(request.url).origin}/api/shipping/turbo/webhook`;

    const maskedKey = config.apiKey ? '********' : '';

    return NextResponse.json({
      configured: Boolean(config.apiKey && config.clientCode),
      clientCode: config.clientCode,
      apiKey: config.apiKey ? maskedKey : '',
      hasApiKey: Boolean(config.apiKey),
      webhookUrl,
      baseUrl: config.baseUrl,
    }, {
      headers: { 'Cache-Control': 'no-store' }
    });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    const actor = await requireActor();
    if (!actor.permissions.includes('system.admin') && !actor.permissions.includes('settings.operations')) {
      return NextResponse.json({ error: 'تعديل إعدادات الربط يتطلب صلاحيات مدير النظام.' }, { status: 403 });
    }
    assertSameOrigin(request);

    const body = await readJsonObject(request);
    const apiKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : '';
    const clientCode = typeof body.clientCode === 'string' || typeof body.clientCode === 'number'
      ? String(body.clientCode).trim()
      : '';

    if (!apiKey) {
      return NextResponse.json({ error: 'يرجى إدخال مفتاح الربط الخاص بك (Authentication Key).' }, { status: 400 });
    }
    if (!clientCode || !/^\d+$/.test(clientCode)) {
      return NextResponse.json({ error: 'كود العميل يجب أن يتكون من أرقام فقط.' }, { status: 400 });
    }

    // Save configuration
    await saveTurboConfig(apiKey, clientCode, actor.id);

    // Test connection with an authenticated endpoint to verify credentials
    let connectionTest: { success: boolean; message: string } = { success: true, message: 'تم حفظ الإعدادات بنجاح.' };
    try {
      const testRes = await turbo('get-area/1', undefined, true);
      if (testRes?.data || testRes?.feed || Array.isArray(testRes)) {
        connectionTest = { success: true, message: 'تم حفظ الإعدادات واختبار الاتصال مع خادم Turbo بنجاح 🟢!' };
      }
    } catch (testErr) {
      connectionTest = {
        success: false,
        message: testErr instanceof Error ? testErr.message.replace(/^VALIDATION:/, '') : 'تم حفظ الإعدادات ولكن فشل اختبار الاتصال بشركة الشحن.'
      };
    }

    return NextResponse.json({
      ok: true,
      message: connectionTest.message,
      test: connectionTest,
    });
  } catch (error) {
    return jsonError(error);
  }
}
