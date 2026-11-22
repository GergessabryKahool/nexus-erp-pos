'use client';

import { useEffect, useRef } from 'react';

type RealtimeListener = (type: string, payload: Record<string, unknown>) => void;
type StatusListener = (connected: boolean) => void;

let sharedSource: EventSource | null = null;
let sharedConnected = false;
const listeners = new Set<RealtimeListener>();
const statusListeners = new Set<StatusListener>();

function notifyStatus(connected: boolean) {
  sharedConnected = connected;
  for (const listener of Array.from(statusListeners)) {
    try { listener(connected); } catch { /* ignore */ }
  }
}

function ensureSharedSource() {
  if (sharedSource || typeof EventSource === 'undefined' || (listeners.size === 0 && statusListeners.size === 0)) return;
  const source = new EventSource('/api/realtime/events');
  source.onopen = () => notifyStatus(true);
  source.onerror = () => notifyStatus(false);
  source.onmessage = event => {
    try {
      const data: unknown = JSON.parse(event.data);
      if (data && typeof data === 'object' && 'type' in data && typeof data.type === 'string') {
        if (data.type === 'connected') notifyStatus(true);
        const payload = 'payload' in data && data.payload && typeof data.payload === 'object'
          ? (data.payload as Record<string, unknown>)
          : {};
        for (const listener of Array.from(listeners)) {
          try { listener(data.type, payload); } catch { /* ignore subscriber errors */ }
        }
      }
    } catch {
      // Ignore malformed or heartbeat events.
    }
  };
  sharedSource = source;
}

function maybeCloseSharedSource() {
  if (listeners.size === 0 && statusListeners.size === 0 && sharedSource) {
    sharedSource.close();
    sharedSource = null;
    sharedConnected = false;
  }
}

/**
 * Subscribe to the single tab-wide SSE stream (/api/realtime/events).
 * Automatically opens on first subscriber and closes when the last unsubscribes.
 */
export function subscribeSharedRealtime(listener: RealtimeListener, onStatus?: StatusListener): () => void {
  listeners.add(listener);
  if (onStatus) {
    statusListeners.add(onStatus);
    onStatus(sharedConnected);
  }
  ensureSharedSource();
  return () => {
    listeners.delete(listener);
    if (onStatus) statusListeners.delete(onStatus);
    maybeCloseSharedSource();
  };
}

export function useRealtimeRefresh(
  enabled: boolean,
  eventPattern: RegExp,
  onRefresh: () => void,
  fallbackIntervalMs = 60_000,
) {
  const callbackRef = useRef(onRefresh);
  const patternRef = useRef(eventPattern);
  callbackRef.current = onRefresh;
  patternRef.current = eventPattern;

  useEffect(() => {
    if (!enabled) return;
    let pendingTimer: number | null = null;
    const scheduleRefresh = () => {
      if (document.visibilityState !== 'visible' || pendingTimer !== null) return;
      pendingTimer = window.setTimeout(() => {
        pendingTimer = null;
        if (document.visibilityState === 'visible') callbackRef.current();
      }, 250);
    };

    const poll = window.setInterval(() => {
      if (document.visibilityState === 'visible') callbackRef.current();
    }, fallbackIntervalMs);

    const unsubscribe = subscribeSharedRealtime(type => {
      if (patternRef.current.test(type)) {
        scheduleRefresh();
      }
    });

    return () => {
      window.clearInterval(poll);
      if (pendingTimer !== null) window.clearTimeout(pendingTimer);
      unsubscribe();
    };
  }, [enabled, fallbackIntervalMs]);
}
