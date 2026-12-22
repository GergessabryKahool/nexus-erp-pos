import { MAX_QUANTITY, MIN_QUANTITY } from '@/lib/domain/units';

// Allocate the difference of rounded cumulative shares. Independently rounding
// every partial return can overpay a fully returned line or leave VAT behind.
export function returnAllocation(
  soldQuantity: number,
  returnedQuantity: number,
  requestedQuantity: number,
  lineTotal: number,
  previouslyAllocated?: number,
): number {
  const share = (quantity: number) => quantity >= soldQuantity
    ? lineTotal
    : Number((lineTotal * quantity / soldQuantity).toFixed(4));
  const cumulativeQuantity = Number((returnedQuantity + requestedQuantity).toFixed(6));
  return Number((share(cumulativeQuantity) - (previouslyAllocated ?? share(returnedQuantity))).toFixed(4));
}

export function calculateReturnAmount(
  soldQuantity: number,
  returnedQuantity: number,
  requestedQuantity: number,
  soldLineTotal: number,
  alreadyRefunded?: number,
): number {
  if (
    !Number.isFinite(soldQuantity) || soldQuantity <= 0 ||
    !Number.isFinite(returnedQuantity) || returnedQuantity < 0 ||
    !Number.isFinite(requestedQuantity) || requestedQuantity < MIN_QUANTITY || requestedQuantity > MAX_QUANTITY ||
    Math.abs(requestedQuantity - Number(requestedQuantity.toFixed(6))) > 1e-9 ||
    !Number.isFinite(soldLineTotal) || soldLineTotal < 0 ||
    (alreadyRefunded !== undefined && (!Number.isFinite(alreadyRefunded) || alreadyRefunded < 0 || alreadyRefunded > soldLineTotal))
  ) {
    throw new Error('VALIDATION:Return item quantities and amount are invalid.');
  }
  const remaining = Number((soldQuantity - returnedQuantity).toFixed(6));
  if (requestedQuantity > remaining + 1e-9) {
    throw new Error('VALIDATION:Return quantity exceeds the unreturned sold quantity.');
  }
  const refund = returnAllocation(soldQuantity, returnedQuantity, requestedQuantity, soldLineTotal, alreadyRefunded);
  if (soldLineTotal > 0 && refund <= 0) {
    throw new Error('VALIDATION:Return quantity is too small for a non-zero refund.');
  }
  return refund;
}
