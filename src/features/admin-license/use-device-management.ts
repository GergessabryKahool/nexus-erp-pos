'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { defaultDeviceListQuery, deviceListStatuses } from '@/lib/security/device-list-input';
import type { DeviceListQuery, DeviceListResult, DeviceManagementAction } from '@/lib/security/device-license-types';
import { fetchDevicePage, postDeviceAction } from './device-api';

export function useDeviceManagement() {
  const [query, setQuery] = useState<DeviceListQuery>({ ...defaultDeviceListQuery });
  const [data, setData] = useState<DeviceListResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const request = useRef<AbortController | null>(null);
  const savingRef = useRef(false);

  const reload = useCallback(async (): Promise<boolean> => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setError('');
    try {
      const result = await fetchDevicePage(query, controller.signal);
      if (controller.signal.aborted) return false;
      setData(result);
      // Deleting/filtering the final row can remove the current page.
      if (query.page > result.pagination.totalPages) setQuery(current => ({ ...current, page: result.pagination.totalPages }));
      return true;
    } catch (cause) {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'تعذر تحميل قائمة الأجهزة.');
      return false;
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [query]);

  useEffect(() => { void reload(); return () => request.current?.abort(); }, [reload]);

  const runAction = useCallback(async (action: DeviceManagementAction, message: string): Promise<boolean> => {
    if (savingRef.current) return false;
    savingRef.current = true;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await postDeviceAction(action);
      setNotice(message);
      await reload();
      return true;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'تعذر حفظ تعديل الجهاز.');
      return false;
    } finally { savingRef.current = false; setSaving(false); }
  }, [reload]);

  function changeStatus(value: string): void {
    const status = deviceListStatuses.find(item => item === value);
    if (status && !savingRef.current) { setNotice(''); setQuery(current => ({ ...current, status, page: 1 })); }
  }
  function changeLimit(limit: number): void {
    if ([25, 50, 100].includes(limit) && !savingRef.current) setQuery(current => ({ ...current, limit, page: 1 }));
  }
  function changePage(page: number): void {
    if (Number.isSafeInteger(page) && page >= 1 && page <= Math.min(data?.pagination.totalPages ?? 1, 10_000) && !savingRef.current) {
      setNotice(''); setQuery(current => ({ ...current, page }));
    }
  }

  return { query, data, loading, saving, error, notice, reload, runAction, changeStatus, changeLimit, changePage };
}

export type DeviceManagementController = ReturnType<typeof useDeviceManagement>;
