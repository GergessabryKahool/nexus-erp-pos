import { readJsonObject } from '@/lib/server/http';
import { NextResponse } from 'next/server';
import { completeSale } from '@/lib/domain/sales';
import { assertActorBranch, assertWarehouseAccess, AuthorizationError, requireActor } from '@/lib/server/auth';
import { query } from '@/lib/server/db';
import { assertSameOrigin, jsonError, positiveNumber, requiredString } from '@/lib/server/http';
import { importQuotaResponse } from '@/lib/server/import-quota';
import { strictFields } from '@/lib/domain/request-validation';

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const paymentMethods = ['CASH', 'CARD', 'BANK', 'WALLET'] as const;
type PaymentMethod = typeof paymentMethods[number];

type ImportedOrder = {
  platform: string;
  externalOrderReference: string;
  branchId: string;
  warehouseId: string;
  paymentMethod: PaymentMethod;
  expectedTotal: number;
  notes?: string;
  items: Array<{ productId: string; unitId: string; quantity: number }>;
};

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('VALIDATION:Invalid CSV import order.');
  return value as Record<string, unknown>;
}

function parseOrder(value: unknown): ImportedOrder {
  const input = record(value);
  strictFields(input,['platform','externalOrderReference','branchId','warehouseId','paymentMethod','expectedTotal','notes','items']);
  const platform = requiredString(input.platform, 'Platform').slice(0, 80);
  const externalOrderReference = requiredString(input.externalOrderReference, 'External order ID').slice(0, 120);
  const branchId = requiredString(input.branchId, 'Branch');
  const warehouseId = requiredString(input.warehouseId, 'Warehouse');
  if (!uuidPattern.test(branchId) || !uuidPattern.test(warehouseId)) throw new Error('VALIDATION:Invalid branch or warehouse ID.');
  const method = requiredString(input.paymentMethod, 'Payment method');
  if (!paymentMethods.includes(method as PaymentMethod)) throw new Error('VALIDATION:CSV payment method must be CASH, CARD, BANK, or WALLET.');
  const expectedTotal = input.expectedTotal;
  if (typeof expectedTotal!=='number'||!Number.isFinite(expectedTotal) || expectedTotal <= 0) throw new Error('VALIDATION:Expected total must be greater than zero.');
  if (!Array.isArray(input.items) || input.items.length === 0 || input.items.length > 100) {
    throw new Error('VALIDATION:Each order must contain 1 to 100 items.');
  }
  const items = input.items.map(value => {
    const item = record(value);
    strictFields(item,['productId','unitId','quantity']);
    const productId = requiredString(item.productId, 'Product');
    const unitId = requiredString(item.unitId, 'Sales unit');
    if (!uuidPattern.test(productId) || !uuidPattern.test(unitId)) throw new Error('VALIDATION:Invalid product or sales unit ID.');
    return { productId, unitId, quantity: positiveNumber(item.quantity, 'Quantity') };
  });
  return {
    platform, externalOrderReference, branchId, warehouseId, paymentMethod: method as PaymentMethod,
    expectedTotal, notes: typeof input.notes === 'string' ? input.notes.slice(0, 1000) : undefined, items
  };
}

export async function POST(request: Request) {
  try {
    const actor = await requireActor(); const can = (permission: string) => actor.permissions.includes('system.admin') || actor.permissions.includes(permission); if (!can('sales.create') && !(can('online.import') && can('online.view'))) throw new AuthorizationError('Missing permission: sales.create');
    assertSameOrigin(request);
    const limited=await importQuotaResponse(actor.id,'sales');if(limited)return limited;
    const body = record(await readJsonObject(request));
    strictFields(body,['orders']);
    if (!Array.isArray(body.orders) || body.orders.length === 0 || body.orders.length > 100) {
      throw new Error('VALIDATION:Import must contain 1 to 100 orders.');
    }
    const orders = body.orders.map(parseOrder);
    const itemCount = orders.reduce((total, order) => total + order.items.length, 0);
    if (itemCount > 500) throw new Error('VALIDATION:Import may not contain more than 500 item rows.');
    const keys = new Set<string>();
    for (const order of orders) {
      const key = `${order.platform.toLowerCase()}\u0000${order.externalOrderReference.toLowerCase()}`;
      if (keys.has(key)) throw new Error('VALIDATION:CSV contains duplicate platform/order IDs.');
      keys.add(key);
    }

    const results = [];
    for (const order of orders) {
      try {
        assertActorBranch(actor, order.branchId);
        await assertWarehouseAccess(actor, order.warehouseId);
        const warehouse = await query<{ branch_id: string }>(
          'SELECT branch_id FROM warehouses WHERE id = $1 AND active = true', [order.warehouseId]
        );
        if (warehouse.rows[0]?.branch_id !== order.branchId) {
          throw new Error('VALIDATION:Selected warehouse does not belong to the selected branch.');
        }
        const shift = order.paymentMethod === 'CASH' ? (await query(`SELECT s.id FROM shifts s JOIN cash_registers r ON r.id = s.cash_register_id WHERE s.user_id = $1 AND r.branch_id = $2 AND s.status = 'OPEN' ORDER BY s.opened_at DESC LIMIT 1`, [actor.id, order.branchId])).rows[0] : null;
        const sale = await completeSale({
          branchId: order.branchId,
          warehouseId: order.warehouseId,
          shiftId: shift?.id ?? null,
          channel: 'ONLINE',
          externalPlatform: order.platform,
          externalOrderReference: order.externalOrderReference,
          expectedTotal: order.expectedTotal,
          notes: order.notes,
          items: order.items,
          payments: [{ method: order.paymentMethod, amount: order.expectedTotal }]
        }, actor.id);
        results.push({
          externalOrderReference: order.externalOrderReference,
          success: true,
          saleNumber: sale.saleNumber,
          total: sale.total
        });
      } catch (error) {
        const message = error instanceof AuthorizationError
          ? error.message
          : error instanceof Error && error.message.startsWith('VALIDATION:')
            ? error.message.slice(11)
            : 'The order could not be imported due to a server error.';
        if (!(error instanceof AuthorizationError) && (!(error instanceof Error) || !error.message.startsWith('VALIDATION:'))) console.error('Sale import failed.');
        results.push({ externalOrderReference: order.externalOrderReference, success: false, error: message });
      }
    }
    const imported = results.filter(result => result.success).length;
    const failed = results.length - imported;
    return NextResponse.json({ imported, failed, results }, { status: failed ? 207 : 201 });
  } catch (error) {
    return jsonError(error);
  }
}
