import { assertQuantityPrecision, MAX_MONETARY_AMOUNT } from '@/lib/domain/units';

export function nonNegativeNumber(value: unknown, label: string, fallback?: number): number {
  if (value === undefined && fallback !== undefined) return fallback;
  if ((typeof value !== 'number' && typeof value !== 'string') || String(value).trim() === '') {
    throw new Error(`VALIDATION:${label} must be a number.`);
  }
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) throw new Error(`VALIDATION:${label} must be zero or greater.`);
  return number;
}

export function validateSaleInput(input: {
  items: Array<{ quantity: number; discount?: number }>;
  payments: Array<{ method: string; amount: number }>;
  customerId?: string | null; shiftId?: string | null;
  onlineOrderId?: string;
}) {
  if (!Array.isArray(input.items) || input.items.length < 1 || input.items.length > 500) throw new Error('VALIDATION:A sale requires 1–500 items.');
  if (!Array.isArray(input.payments) || input.payments.length > 10) throw new Error('VALIDATION:A sale accepts at most 10 payments.');
  for (const item of input.items) {
    if (!item || typeof item.quantity !== 'number') throw new Error('VALIDATION:Sale quantities must be greater than zero.');
    assertQuantityPrecision(item.quantity, 6, 'Sale quantity');
    if (item.discount !== undefined && (!Number.isFinite(item.discount) || item.discount < 0 || item.discount > MAX_MONETARY_AMOUNT)) throw new Error('VALIDATION:Discount must be zero or greater.');
  }
  for (const payment of input.payments) {
    if (!payment || (!['CASH', 'CARD', 'BANK', 'WALLET', 'CREDIT','GIFT'].includes(payment.method) && !(payment.method==='COURIER' && input.onlineOrderId)) || !Number.isFinite(payment.amount) || payment.amount < 0.0001 || payment.amount > MAX_MONETARY_AMOUNT || Math.abs(payment.amount - Number(payment.amount.toFixed(4))) > 1e-9) throw new Error('VALIDATION:Payment method or amount is invalid.');
  }
  if (input.payments.some(payment => payment.method === 'CASH') && !input.shiftId) throw new Error('VALIDATION:Open a shift before accepting cash.');
  if (input.payments.some(payment => payment.method === 'CREDIT') && !input.customerId) throw new Error('VALIDATION:Credit sales require a registered customer.');
  if(input.payments.some(payment=>payment.method==='GIFT')&&input.payments.length!==1)throw new Error('VALIDATION:Gift card checkout currently requires one gift-card payment for the full ticket.');
}
