import { NextResponse } from 'next/server';
import { requireActor } from '@/lib/server/auth';
import { assertSameOrigin, jsonError, readJsonObject } from '@/lib/server/http';
import { actionData, actionForActor, executeAction } from '@/lib/server/action-controller';
import { consumeRequestQuota } from '@/lib/server/request-rate-limit';

type Context = { params: Promise<{ action: string }> };

export async function GET(request: Request, context: Context) {
  try {
    const actor = await requireActor();
    const { action } = await context.params;
    actionForActor(action, actor);
    if (new URL(request.url).searchParams.size) throw new Error('VALIDATION:Unknown action query parameter.');
    return NextResponse.json(await actionData(action, actor));
  } catch (error) { return jsonError(error); }
}

export async function POST(request: Request, context: Context) {
  try {
    const actor = await requireActor();
    const { action } = await context.params;
    actionForActor(action, actor);
    assertSameOrigin(request);
    if (new URL(request.url).searchParams.size) throw new Error('VALIDATION:Unknown action query parameter.');
    const quota = await consumeRequestQuota('actions.write', actor.id, 120, 60_000);
    if (!quota.allowed) return NextResponse.json({ error: 'Too many operation requests.' }, { status: 429, headers: { 'Retry-After': '60' } });
    return NextResponse.json(await executeAction(action, await readJsonObject(request), actor), { status: 201 });
  } catch (error) { return jsonError(error); }
}
