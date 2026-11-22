'use client';

import { createContext, useContext } from 'react';

const CspNonce = createContext<string | undefined>(undefined);

export function CspNonceProvider({ nonce, children }: { nonce?: string; children: React.ReactNode }) {
  return <CspNonce.Provider value={nonce}>{children}</CspNonce.Provider>;
}

export function useCspNonce() { return useContext(CspNonce); }
