import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { actorForSessionToken, requireActor } from '@/lib/server/auth';
import { SESSION_COOKIE } from '@/lib/security/session';
import { canReceiveRealtimeEvent } from '@/lib/security/realtime-policy';
import { enforceApplicationLicense } from '@/lib/security/license';
import { jsonError } from '@/lib/server/http';
import { acquireRealtimeSlot, subscribeToRealtimeEvents } from '@/lib/server/realtime-events';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function validateStreamActor(token: string | undefined) {
  const actor = await actorForSessionToken(token);
  if (!actor) return null;
  if (!actor.permissions.includes('system.admin')) {
    try { await enforceApplicationLicense(); } catch { return null; }
  }
  return actor;
}

export async function GET(request: Request) {
  let releaseSlot: (() => void) | null = null;
  try {
    const initialActor = await requireActor();
    releaseSlot = acquireRealtimeSlot(initialActor.id);
    if (!releaseSlot) {
      return NextResponse.json({ error: 'Too many active realtime streams.' }, { status: 429, headers: { 'Cache-Control': 'no-store', 'Retry-After': '10' } });
    }
    const token = (await cookies()).get(SESSION_COOKIE)?.value;

    const encoder = new TextEncoder();
    let cleanup: (() => void) | null = null;
    let heartbeatTimer: NodeJS.Timeout | null = null;
    let lifetimeTimer: NodeJS.Timeout | null = null;
    let closed = false;
    let closeStream: (() => void) | undefined;
    const dispose = () => {
      if (closed) return;
      closed = true;
      cleanup?.();
      releaseSlot?.();
      releaseSlot = null;
      if (heartbeatTimer) clearInterval(heartbeatTimer);
      if (lifetimeTimer) clearTimeout(lifetimeTimer);
      request.signal.removeEventListener('abort', abort);
    };
    const abort = () => { dispose(); closeStream?.(); };

    const stream = new ReadableStream({
      start(controller) {
        closeStream = () => { try { controller.close(); } catch { /* Already closed. */ } };
        // Initial connection message
        controller.enqueue(encoder.encode(`data: ${JSON.stringify({ type: 'connected', time: Date.now() })}\n\n`));

        // Subscribe to server events
        cleanup = subscribeToRealtimeEvents(event => {
          void validateStreamActor(token).then(actor => {
            if (!actor) { abort(); return; }
            if (!closed && canReceiveRealtimeEvent(actor, event)) controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
          }).catch(abort);
        });

        // Keep-alive heartbeat every 20 seconds
        heartbeatTimer = setInterval(() => {
          void validateStreamActor(token).then(actor => {
            if (!actor) { abort(); return; }
            if (!closed) controller.enqueue(encoder.encode(': ping\n\n'));
          }).catch(abort);
        }, 20_000);
        lifetimeTimer = setTimeout(abort, 5 * 60_000);
        request.signal.addEventListener('abort', abort, { once: true });
        if (request.signal.aborted) abort();
      },
      cancel() {
        dispose();
      }
    });

    return new Response(stream, {
      headers: {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'private, no-cache, no-store, no-transform',
        'Connection': 'keep-alive',
        'X-Accel-Buffering': 'no',
      }
    });
  } catch (error) {
    releaseSlot?.();
    return jsonError(error);
  }
}
