export function calculateReturnAmount(
  soldQuantity: number,
  returnedQuantity: number,
  requestedQuantity: number,
  soldLineTotal: number,
): number {
  if (
    !Number.isFinite(soldQuantity) || soldQuantity <= 0 ||
    !Number.isFinite(returnedQuantity) || returnedQuantity < 0 ||
    !Number.isFinite(requestedQuantity) || requestedQuantity <= 0 ||
    !Number.isFinite(soldLineTotal) || soldLineTotal < 0
  ) {
    throw new Error('VALIDATION:Return item quantities and amount are invalid.');
  }
  if (requestedQuantity > soldQuantity - returnedQuantity + 0.000001) {
    throw new Error('VALIDATION:Return quantity exceeds the unreturned sold quantity.');
  }
  return Number((soldLineTotal * requestedQuantity / soldQuantity).toFixed(4));
}
