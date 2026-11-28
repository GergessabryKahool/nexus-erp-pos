import { parseSaleRequest } from '@/lib/domain/sale-request';
import { parseWalletCheckoutDraft } from '@/lib/domain/wallet-validation';
import { amount } from '@/lib/domain/ledger';
import { inputObject, strictFields } from '@/lib/domain/request-validation';
import { ValidationError } from '@/lib/server/errors';

export function parseCheckoutRequest(value: unknown) {
  const input = inputObject(value, 'Checkout');
  strictFields(input, ['sale', 'wallet']);
  const sale = parseSaleRequest(input.sale, { allowWallet: true });
  const wallet = input.wallet === undefined ? undefined : parseWalletCheckoutDraft(input.wallet);
  const walletTotal = amount(sale.payments.filter(payment => payment.method === 'WALLET').reduce((sum, payment) => sum + payment.amount, 0));
  if (walletTotal > 0 && !wallet) throw new ValidationError('Wallet payment details are required for checkout.');
  if (wallet && (walletTotal <= 0 || Math.abs(wallet.amount - walletTotal) > 0.00001))
    throw new ValidationError('Wallet details must match the wallet portion of the sale.');
  return { sale, wallet };
}

export type AtomicCheckoutInput = ReturnType<typeof parseCheckoutRequest>;
