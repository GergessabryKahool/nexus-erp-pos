import { MAX_QUANTITY, MIN_QUANTITY } from '@/lib/domain/units';

export function calculateReturnAmount(
  soldQuantity: number,
  returnedQuantity: number,
  requestedQuantity: number,
  soldLineTotal: number,
): number {
  if (
    !Number.isFinite(soldQuantity) || soldQuantity <= 0 ||
    !Number.isFinite(returnedQuantity) || returnedQuantity < 0 ||
    !Number.isFinite(requestedQuantity) || requestedQuantity < MIN_QUANTITY || requestedQuantity > MAX_QUANTITY ||
    Math.abs(requestedQuantity - Number(requestedQuantity.toFixed(6))) > 1e-9 ||
    !Number.isFinite(soldLineTotal) || soldLineTotal < 0
  ) {
    throw new Error('VALIDATION:Return item quantities and amount are invalid.');
  }
  const remaining = Number((soldQuantity - returnedQuantity).toFixed(6));
  if (requestedQuantity > remaining + 1e-9) {
    throw new Error('VALIDATION:Return quantity exceeds the unreturned sold quantity.');
  }
  const refund = Number((soldLineTotal * requestedQuantity / soldQuantity).toFixed(4));
  if (soldLineTotal > 0 && refund <= 0) {
    throw new Error('VALIDATION:Return quantity is too small for a non-zero refund.');
  }
  return refund;
}
