'use client';
import { useCallback, useEffect, useState } from 'react';
import { useRequestController } from '@/lib/client/use-request-controller';
import { subscribeSharedRealtime } from '@/lib/client/use-realtime-refresh';
import { loadRestaurantOrders } from './api';
import type { RestaurantOrder } from './types';

export function useRestaurantOrders(enabled: boolean, tableId?: string) {
  const [orders, setOrders] = useState<RestaurantOrder[]>([]);
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState('');
  const [live, setLive] = useState(false);
  const startRequest = useRequestController();
  const refresh = useCallback(async () => {
    const controller = startRequest();
    if (!enabled) { setOrders([]); setLoading(false); return; }
    setLoading(true); setError('');
    try { const result = await loadRestaurantOrders(controller.signal, tableId); if (!controller.signal.aborted) setOrders(result); }
    catch (cause) { if (!controller.signal.aborted) { setOrders([]); setError(cause instanceof Error ? cause.message : 'Restaurant orders could not be loaded.'); } }
    finally { if (!controller.signal.aborted) setLoading(false); }
  }, [enabled, tableId, startRequest]);
  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => {
    if (!enabled) return;
    const poll = window.setInterval(() => { if (document.visibilityState === 'visible') void refresh(); }, 30_000);
    const refreshEvent = () => { void refresh(); };
    window.addEventListener('gerges-restaurant-refresh', refreshEvent);
    const unsubscribe = subscribeSharedRealtime(
      type => { if (/^(order:|kitchen:|restaurant:)/.test(type)) void refresh(); },
      connected => setLive(connected),
    );
    return () => { window.clearInterval(poll); window.removeEventListener('gerges-restaurant-refresh', refreshEvent); unsubscribe(); };
  }, [enabled, refresh]);
  return { orders, loading, error, live, refresh };
}
