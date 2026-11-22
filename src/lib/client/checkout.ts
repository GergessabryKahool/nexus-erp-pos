import { serverApi } from '@/lib/client-api';
import type { SaleInput } from '@/lib/domain/sales';
import type { CreateTransferInput, WalletTransferStatus } from '@/lib/domain/wallet-types';

export type CheckoutRequest = Omit<SaleInput, 'stockAlreadyPosted' | 'restaurantOrderId' | 'onlineOrderId'> & { requestKey: string };
export type CheckoutReceipt = { id: string; saleNumber: string; total: number };
export type CheckoutWalletDraft = Omit<CreateTransferInput, 'saleId' | 'onlineOrderId'>;
export type WalletRecovery = { request: CreateTransferInput; saleNumber: string; message: string };
type WalletResult = { kind: 'registered'; status: WalletTransferStatus } | { kind: 'failed'; recovery: WalletRecovery };

export async function registerCheckoutWallet(request: CreateTransferInput): Promise<WalletTransferStatus> {
  const result = await serverApi<{ status?: unknown }>('/api/payments/wallet', { method: 'POST', body: JSON.stringify(request) });
  if (result?.status !== 'PENDING' && result?.status !== 'CONFIRMED' && result?.status !== 'REJECTED' && result?.status !== 'EXPIRED') {
    throw new Error('Wallet registration could not be verified.');
  }
  return result.status;
}

/** New wallet checkouts use one transaction; an uncertain response retries the same checkout key. */
export async function saveCheckout(request: CheckoutRequest, wallet?: CheckoutWalletDraft): Promise<{ sale: CheckoutReceipt; wallet: WalletResult | null }> {
  const response: { sale?: { id?: unknown; saleNumber?: unknown; total?: unknown }; wallet?: { status?: unknown } } = wallet
    ? await serverApi<{ sale?: { id?: unknown; saleNumber?: unknown; total?: unknown }; wallet?: { status?: unknown } }>('/api/checkout', { method: 'POST', body: JSON.stringify({ sale: request, wallet }) })
    : { sale: await serverApi<{ id?: unknown; saleNumber?: unknown; total?: unknown }>('/api/sales', { method: 'POST', body: JSON.stringify(request) }) };
  const result = response.sale;
  if (!result) throw new Error('The checkout response could not be verified. Retry with the same checkout request.');
  if (typeof result?.id !== 'string' || !result.id || typeof result.saleNumber !== 'string' || !result.saleNumber || (typeof result.total !== 'number' && typeof result.total !== 'string') || !Number.isFinite(Number(result.total))) {
    throw new Error('The sale response could not be verified. Retry with the same checkout request.');
  }
  const sale: CheckoutReceipt = { id: result.id, saleNumber: result.saleNumber, total: Number(result.total) };
  if (!wallet) return { sale, wallet: null };
  const status = response.wallet?.status;
  if (status !== 'PENDING' && status !== 'CONFIRMED' && status !== 'REJECTED' && status !== 'EXPIRED')
    throw new Error('Wallet checkout could not be verified. Retry with the same checkout request.');
  return { sale, wallet: { kind: 'registered', status } };
}
