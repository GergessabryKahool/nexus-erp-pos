import type { SaleInput } from '@/lib/domain/sales';
import { boundedText, enumValue, finiteNumber, inputObject, optionalUuid, strictFields } from '@/lib/domain/request-validation';
import { ValidationError } from '@/lib/server/errors';
import { requiredUuid } from '@/lib/server/http';

/** Public checkout DTO: internal price/stock/settlement overrides are never accepted. */
export function parseSaleRequest(value: unknown): SaleInput {
  const input = inputObject(value);
  strictFields(input, ['requestKey','branchId','warehouseId','shiftId','channel','externalPlatform','externalOrderReference','tipTotal','expectedTotal','customerId','couponId','notes','items','payments']);
  const channel = input.channel === undefined ? 'POS' : enumValue(input.channel, ['POS','ONLINE'], 'Channel');
  const externalPlatform = boundedText(input.externalPlatform, 'Platform', 80, channel === 'ONLINE') ?? null;
  const externalOrderReference = boundedText(input.externalOrderReference, 'External order reference', 120, channel === 'ONLINE') ?? null;
  if (!Array.isArray(input.items) || input.items.length < 1 || input.items.length > 500) throw new ValidationError('A sale requires 1–500 items.');
  if (!Array.isArray(input.payments) || input.payments.length > 10) throw new ValidationError('A sale accepts at most 10 payments.');
  return {
    requestKey: requiredUuid(input.requestKey, 'Checkout request'),
    branchId: requiredUuid(input.branchId, 'Branch'),
    warehouseId: requiredUuid(input.warehouseId, 'Warehouse'),
    shiftId: optionalUuid(input.shiftId, 'Shift'),
    customerId: optionalUuid(input.customerId, 'Customer'),
    couponId: optionalUuid(input.couponId, 'Reward coupon'),
    channel, externalPlatform, externalOrderReference,
    tipTotal: input.tipTotal === undefined ? 0 : finiteNumber(input.tipTotal, 'Tip'),
    expectedTotal: input.expectedTotal === undefined ? undefined : finiteNumber(input.expectedTotal, 'Expected total'),
    notes: boundedText(input.notes, 'Notes', 1000),
    items: input.items.map(value => {
      const item = inputObject(value, 'Sale item');
      strictFields(item, ['productId','variantId','unitId','quantity','discount','deviceScan']);
      const quantity = finiteNumber(item.quantity, 'Quantity', Number.MIN_VALUE);
      return { productId: requiredUuid(item.productId, 'Product'), variantId: optionalUuid(item.variantId, 'Variant'),
        unitId: requiredUuid(item.unitId, 'Unit'), quantity,
        discount: item.discount === undefined ? undefined : finiteNumber(item.discount, 'Discount'),
        deviceScan: boundedText(item.deviceScan, 'Device scan', 120) };
    }),
    payments: input.payments.map(value => {
      const payment = inputObject(value, 'Payment');
      strictFields(payment, ['method','amount','reference']);
      return { method: enumValue(payment.method, ['CASH','CARD','BANK','WALLET','CREDIT','GIFT'], 'Payment method'),
        amount: finiteNumber(payment.amount, 'Payment amount', Number.MIN_VALUE), reference: boundedText(payment.reference, 'Payment reference', 256) };
    }),
  };
}
