import { NextResponse } from 'next/server';
import { parsePreferences } from '@/lib/domain/preferences';
import { requireActor } from '@/lib/server/auth';
import { assertSameOrigin, jsonError, readJsonObject } from '@/lib/server/http';
import { getUserPreferences, saveUserPreferences } from '@/lib/server/user-preferences';

export async function GET() {
  try {
    const actor = await requireActor();
    return NextResponse.json(await getUserPreferences(actor.id), { headers: { 'Cache-Control':'no-store' } });
  } catch (error) { return jsonError(error); }
}

export async function PATCH(request: Request) {
  try {
    const actor = await requireActor();
    assertSameOrigin(request);
    await saveUserPreferences(actor.id, parsePreferences(await readJsonObject(request, 256_000)));
    return NextResponse.json({ ok: true });
  } catch (error) { return jsonError(error); }
}
