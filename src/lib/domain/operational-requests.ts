import { boundedText, enumValue, finiteNumber, inputObject, optionalUuid, strictFields } from '@/lib/domain/request-validation';
import { requiredUuid } from '@/lib/server/http';
import { ValidationError } from '@/lib/server/errors';
import type { receiveGoods } from '@/lib/domain/purchasing';
import type { createRestaurantOrder } from '@/lib/domain/restaurant';

export function parseReceiptRequest(value: unknown): Parameters<typeof receiveGoods>[0] {
  const input=inputObject(value);
  strictFields(input,['requestKey','supplierId','warehouseId','purchaseOrderId','items']);
  if(!Array.isArray(input.items)||input.items.length<1||input.items.length>500)throw new ValidationError('A receipt requires 1–500 items.');
  return { requestKey:requiredUuid(input.requestKey,'Receipt request'), supplierId:requiredUuid(input.supplierId,'Supplier'),
    warehouseId:requiredUuid(input.warehouseId,'Warehouse'), purchaseOrderId:optionalUuid(input.purchaseOrderId,'Purchase order'),
    items:input.items.map(value=>{
      const item=inputObject(value,'Receipt item');
      strictFields(item,['productId','variantId','unitId','quantity','unitCost','lotCode','expiresOn']);
      const expiresOn=boundedText(item.expiresOn,'Expiry',10)??null;
      if(expiresOn&&(!/^\d{4}-\d{2}-\d{2}$/.test(expiresOn)||!Number.isFinite(Date.parse(expiresOn))||new Date(expiresOn).toISOString().slice(0,10)!==expiresOn))throw new ValidationError('Invalid expiry date.');
      return { productId:requiredUuid(item.productId,'Product'),variantId:optionalUuid(item.variantId,'Variant'),unitId:requiredUuid(item.unitId,'Unit'),
        quantity:finiteNumber(item.quantity,'Quantity',Number.MIN_VALUE),unitCost:finiteNumber(item.unitCost,'Unit cost'),
        lotCode:boundedText(item.lotCode,'Lot code',120),expiresOn };
    }) };
}

export function parseRestaurantOrderRequest(value: unknown): Parameters<typeof createRestaurantOrder>[0] {
  const input=inputObject(value);
  strictFields(input,['requestKey','branchId','warehouseId','tableId','customerId','orderType','items']);
  if(!Array.isArray(input.items)||input.items.length<1||input.items.length>100)throw new ValidationError('An order requires 1–100 items.');
  return { requestKey:requiredUuid(input.requestKey,'Order request'),branchId:requiredUuid(input.branchId,'Branch'),warehouseId:optionalUuid(input.warehouseId,'Warehouse'),
    tableId:optionalUuid(input.tableId,'Table'),customerId:optionalUuid(input.customerId,'Customer'),orderType:enumValue(input.orderType,['DINE_IN','TAKEAWAY','DELIVERY'],'Order type'),
    items:input.items.map(value=>{
      const item=inputObject(value,'Order item');strictFields(item,['productId','variantId','quantity','modifierIds']);
      if(item.modifierIds!==undefined&&(!Array.isArray(item.modifierIds)||item.modifierIds.length>20))throw new ValidationError('Invalid modifiers.');
      const modifierIds=(item.modifierIds as unknown[]|undefined)?.map(id=>requiredUuid(id,'Modifier'));
      if(modifierIds&&new Set(modifierIds).size!==modifierIds.length)throw new ValidationError('Duplicate modifier.');
      return {productId:requiredUuid(item.productId,'Product'),variantId:optionalUuid(item.variantId,'Variant'),quantity:finiteNumber(item.quantity,'Quantity',Number.MIN_VALUE),modifierIds};
    }) };
}
