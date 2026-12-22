import { NextResponse } from 'next/server';
import { currentActor, AuthenticationError, AuthorizationError } from '@/lib/server/auth';
import { consumeRequestQuota } from '@/lib/server/request-rate-limit';
import { assertSameOrigin, jsonError, readJsonObject } from '@/lib/server/http';
import { trustedClientAddress } from '@/lib/security/trusted-client-address';
import { enforceApplicationLicense } from '@/lib/security/license';
import {
  assistantStatusPayload, handleAssistantQuery, queryComplaintStatus, createComplaintTicket,
  getSalesReport, getInventoryReport, getShiftsReport,
  canViewSales, canViewInventory, canViewShifts, assertAssistantSupportAccess,
} from '@/lib/server/assistant';
import { parseAssistantAction } from '@/lib/server/assistant-input';
import { getApplicationSettingsSafe } from '@/lib/server/application-settings';

async function assertAssistantEnabled() {
  const settings = await getApplicationSettingsSafe();
  if (settings.enableAiAssistant === false) {
    throw new AuthorizationError('المساعد الذكي معطل حاليًا من قِبل مسؤول النظام.');
  }
}

export async function GET(request: Request) {
  try {
    await assertAssistantEnabled();
    const actor = await currentActor();
    if (actor) await enforceApplicationLicense();
    if (new URL(request.url).search) throw new Error('VALIDATION:Unexpected assistant query parameters.');
    return NextResponse.json(await assistantStatusPayload(actor));
  } catch (error) { return jsonError(error); }
}

export async function POST(request: Request) {
  try {
    await assertAssistantEnabled();
    const actor = await currentActor();
    assertSameOrigin(request);
    if (actor) await enforceApplicationLicense();
    const action = parseAssistantAction(await readJsonObject(request, 64 * 1024));
    if (action.action === 'query_ticket') assertAssistantSupportAccess(actor);
    if (action.action === 'create_ticket') assertAssistantSupportAccess(actor, true);
    if (action.action === 'quick_report') {
      if (!actor) throw new AuthenticationError('يرجى تسجيل الدخول لعرض التقارير.');
      const allowed = action.reportType === 'sales' ? canViewSales(actor) : action.reportType === 'inventory' ? canViewInventory(actor) : canViewShifts(actor);
      if (!allowed) throw new AuthorizationError('لا تملك صلاحية عرض هذا التقرير.');
    }
    const address = trustedClientAddress(request.headers.get('x-forwarded-for'), process.env.TRUSTED_PROXY_HOPS);
    const quota = await consumeRequestQuota(
      actor ? 'assistant.chat' : 'assistant.public',
      actor?.id || address || 'public-unresolved',
      actor ? 60 : 15,
      60_000,
    );
    if (!quota.allowed) return NextResponse.json({ error: 'تم تجاوز الحد الأقصى للطلبات. يرجى الانتظار دقيقة.' }, { status: 429, headers: { 'Retry-After': '60' } });
    if (action.action === 'chat') return NextResponse.json(await handleAssistantQuery(action.input, actor));
    if (action.action === 'query_ticket') {
      const ticket = await queryComplaintStatus(action.ticketNumber, actor);
      return NextResponse.json(ticket ? { found: true, ticket } : { found: false, message: 'لم يتم العثور على تذكرة متاحة لحسابك بهذا الرقم.' });
    }
    if (action.action === 'create_ticket') {
      return NextResponse.json({ success: true, ticket: await createComplaintTicket(action.input, actor) }, { status: 201 });
    }
    if (action.reportType === 'sales') return NextResponse.json({ type: 'sales', sales: await getSalesReport(actor) });
    if (action.reportType === 'inventory') return NextResponse.json({ type: 'inventory', inventory: await getInventoryReport(actor) });
    return NextResponse.json({ type: 'shifts', shifts: await getShiftsReport(actor) });
  } catch (error) { return jsonError(error); }
}
