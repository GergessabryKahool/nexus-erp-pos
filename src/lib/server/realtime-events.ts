import { EventEmitter } from 'node:events';

export type RealtimeEvent = {
  type: string;
  payload: Record<string, unknown>;
  timestamp?: number;
};

// Global event bus for the Node.js application process
declare global {
  // eslint-disable-next-line no-var
  var __gergesRealtimeEmitter: EventEmitter | undefined;
  // eslint-disable-next-line no-var
  var __gergesRealtimeSlots: { total: number; byUser: Map<string, number> } | undefined;
}

const MAX_GLOBAL_REALTIME_CONNECTIONS = 200;
const MAX_USER_REALTIME_CONNECTIONS = 8;

function getSlots() {
  if (!globalThis.__gergesRealtimeSlots) {
    globalThis.__gergesRealtimeSlots = { total: 0, byUser: new Map<string, number>() };
  }
  return globalThis.__gergesRealtimeSlots;
}

export function acquireRealtimeSlot(userId: string): (() => void) | null {
  const slots = getSlots();
  const userCount = slots.byUser.get(userId) ?? 0;
  if (slots.total >= MAX_GLOBAL_REALTIME_CONNECTIONS || userCount >= MAX_USER_REALTIME_CONNECTIONS) {
    return null;
  }
  slots.total += 1;
  slots.byUser.set(userId, userCount + 1);
  let released = false;
  return () => {
    if (released) return;
    released = true;
    slots.total = Math.max(0, slots.total - 1);
    const next = (slots.byUser.get(userId) ?? 1) - 1;
    if (next <= 0) slots.byUser.delete(userId);
    else slots.byUser.set(userId, next);
  };
}

function getEmitter(): EventEmitter {
  if (!globalThis.__gergesRealtimeEmitter) {
    globalThis.__gergesRealtimeEmitter = new EventEmitter();
    globalThis.__gergesRealtimeEmitter.setMaxListeners(250);
  }
  return globalThis.__gergesRealtimeEmitter;
}

export function broadcastRealtimeEvent(eventOrType: RealtimeEvent | string, maybePayload?: Record<string, unknown>) {
  try {
    const event: RealtimeEvent = typeof eventOrType === 'string'
      ? { type: eventOrType, payload: maybePayload || {} }
      : eventOrType;
    const emitter = getEmitter();
    emitter.emit('event', {
      ...event,
      timestamp: event.timestamp || Date.now()
    });
  } catch {
    console.error('Realtime delivery failed.');
  }
}

export function subscribeToRealtimeEvents(listener: (event: RealtimeEvent) => void) {
  const emitter = getEmitter();
  emitter.on('event', listener);
  return () => {
    emitter.off('event', listener);
  };
}
