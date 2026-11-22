'use client';

import { useCallback, useEffect, useRef } from 'react';

/** Cancel superseded reads and prevent their results surviving a screen change. */
export function useRequestController() {
  const pending = useRef<AbortController | null>(null);

  useEffect(() => () => pending.current?.abort(), []);

  return useCallback(() => {
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    return controller;
  }, []);
}
