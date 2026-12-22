import type { PoolClient } from 'pg';
import { ValidationError } from '@/lib/server/errors';

export const MIN_QUANTITY = 0.000001;
export const MAX_QUANTITY = 1_000_000;
export const MAX_MONETARY_AMOUNT = 100_000_000;

export type UnitPrecision = {
  dimension: string;
  decimalPrecision: number;
};

/** Rejects quantities outside safe numeric bounds or exceeding the allowed decimal precision. */
export function assertQuantityPrecision(quantity: number, maxDecimals = 6, label = 'Quantity'): void {
  if (!Number.isFinite(quantity) || quantity < MIN_QUANTITY || quantity > MAX_QUANTITY) {
    throw new ValidationError(`${label} must be between ${MIN_QUANTITY} and ${MAX_QUANTITY}.`);
  }
  const precision = Math.min(6, Math.max(0, Math.trunc(Number(maxDecimals) || 0)));
  if (precision === 0 ? !Number.isInteger(quantity) : Math.abs(quantity - Number(quantity.toFixed(precision))) > 1e-9) {
    throw new ValidationError(
      precision === 0
        ? `${label} for whole-unit items must be a whole number.`
        : `${label} cannot have more than ${precision} decimal places.`
    );
  }
}

/** Absolute counts may be zero and can exceed the single-sale quantity limit. */
export function assertStockQuantityForUnit(quantity: number, unit: UnitPrecision): void {
  const precision = unit.dimension === 'COUNT' ? 0 : Math.min(6, unit.decimalPrecision);
  if (!Number.isFinite(quantity) || quantity < 0 || quantity !== Number(quantity.toFixed(precision))) {
    throw new ValidationError(precision === 0
      ? 'Stock in this unit must be a whole number.'
      : `Stock in this unit cannot have more than ${precision} decimal places.`);
  }
}

export function assertQuantityForUnit(quantity: number, unit: UnitPrecision, label = 'Quantity'): void {
  const precision = unit.dimension === 'COUNT' ? 0 : unit.decimalPrecision;
  assertQuantityPrecision(quantity, precision, label);
}

export async function convertQuantity(client: PoolClient, quantity: number, fromUnitId: string, toUnitId: string, productId?: string): Promise<number> {
  if (!Number.isFinite(quantity) || quantity <= 0) throw new Error('VALIDATION:Quantity must be greater than zero.');
  if (fromUnitId === toUnitId) return quantity;
  if (productId) {
    const product = (await client.query('SELECT inventory_unit_id FROM products WHERE id=$1', [productId])).rows[0];
    const factors = (await client.query<{ unit_id: string; factor: string }>('SELECT unit_id,factor FROM product_unit_conversions WHERE product_id=$1 AND unit_id=ANY($2::uuid[])', [productId, [fromUnitId,toUnitId]])).rows;
    const from = fromUnitId === product?.inventory_unit_id ? 1 : Number(factors.find(row => row.unit_id === fromUnitId)?.factor || 0);
    const to = toUnitId === product?.inventory_unit_id ? 1 : Number(factors.find(row => row.unit_id === toUnitId)?.factor || 0);
    if (from && to) return quantity * from / to;
    if (from && product) return convertQuantity(client,quantity*from,product.inventory_unit_id,toUnitId);
    if (to && product) return (await convertQuantity(client,quantity,fromUnitId,product.inventory_unit_id))/to;
  }
  const direct = await client.query<{ factor: string }>(
    'SELECT factor FROM unit_conversions WHERE from_unit_id = $1 AND to_unit_id = $2', [fromUnitId, toUnitId]
  );
  if (direct.rows[0]) return quantity * Number(direct.rows[0].factor);
  const reverse = await client.query<{ factor: string }>(
    'SELECT factor FROM unit_conversions WHERE from_unit_id = $1 AND to_unit_id = $2', [toUnitId, fromUnitId]
  );
  if (reverse.rows[0]) return quantity / Number(reverse.rows[0].factor);
  const edges = (await client.query<{from_unit_id:string;to_unit_id:string;factor:string}>('SELECT from_unit_id,to_unit_id,factor FROM unit_conversions')).rows;
  const visited = new Set([fromUnitId]);
  const queue = [{id:fromUnitId,factor:1}];
  for (const current of queue) for (const edge of edges) {
    const next = edge.from_unit_id === current.id ? {id:edge.to_unit_id,factor:current.factor*Number(edge.factor)} : edge.to_unit_id === current.id ? {id:edge.from_unit_id,factor:current.factor/Number(edge.factor)} : null;
    if (!next || visited.has(next.id)) continue;
    if (next.id === toUnitId) return quantity*next.factor;
    visited.add(next.id); queue.push(next);
  }
  throw new Error('VALIDATION:No compatible unit conversion exists for this product.');
}
