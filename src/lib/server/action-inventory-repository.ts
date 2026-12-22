import { assertStockQuantityForUnit } from '@/lib/domain/units';
import type { PoolClient } from 'pg';
import type { ActionInput, ActionResult } from '@/lib/domain/action-input';
import { assertActorBranch, type Actor } from '@/lib/server/auth';
import { lockDeviceInventory, postInventoryMovement } from '@/lib/domain/inventory';
export async function runInventoryAction(client: PoolClient, action: string, body: ActionInput, actor: Actor): Promise<ActionResult> {
    let id: string;
    if (['stock-count', 'stock-reserve', 'stock-release'].includes(action)) {
        let reservation;
        if (action === 'stock-release') {
            reservation = (await client.query('SELECT * FROM inventory_reservations WHERE id=$1 FOR UPDATE', [body.string('id')])).rows[0];
            if (!reservation || reservation.status !== 'ACTIVE')
                throw new Error('VALIDATION:Active reservation was not found.');
            body.setTrustedReference('warehouseId', reservation.warehouse_id);
            body.setTrustedReference('productId', reservation.product_id);
        }
        const isRelease = action === 'stock-release';
        const warehouse = (await client.query(`SELECT branch_id FROM warehouses WHERE id=$1${isRelease ? '' : ' AND active'}`, [body.string('warehouseId')])).rows[0];
        if (!warehouse)
            throw new Error(isRelease ? 'VALIDATION:Warehouse was not found.' : 'VALIDATION:Active warehouse was not found.');
        assertActorBranch(actor, warehouse.branch_id);
        const product = (await client.query(`SELECT p.inventory_unit_id,p.device_details,u.dimension,u.decimal_precision AS "decimalPrecision" FROM products p JOIN units u ON u.id=p.inventory_unit_id WHERE p.id=$1${isRelease ? '' : ' AND archived_at IS NULL AND track_inventory'}`, [body.string('productId')])).rows[0];
        if (!product)
            throw new Error(isRelease ? 'VALIDATION:Product was not found.' : 'VALIDATION:Choose an active stocked product.');
        await lockDeviceInventory(client, body.string('productId'), product.device_details);
        await client.query('INSERT INTO inventory_balances (warehouse_id,product_id) VALUES ($1,$2) ON CONFLICT (warehouse_id,location_id,product_id,variant_id) DO NOTHING', [body.string('warehouseId'), body.string('productId')]);
        const balance = (await client.query('SELECT id,quantity,reserved_quantity FROM inventory_balances WHERE warehouse_id=$1 AND product_id=$2 AND location_id IS NULL AND variant_id IS NULL FOR UPDATE', [body.string('warehouseId'), body.string('productId')])).rows[0];
        if (action === 'stock-count') {
            assertStockQuantityForUnit(body.number('countedQuantity'), product);
            if (Number(balance.quantity) !== body.number('expectedQuantity'))
                throw new Error('VALIDATION:Stock changed since the count started. Refresh the expected quantity.');
            const variance = Number((body.number('countedQuantity') - body.number('expectedQuantity')).toFixed(6));
            if (body.number('countedQuantity') < Number(balance.reserved_quantity))
                throw new Error('VALIDATION:Counted stock is below reserved stock.');
            id = (await client.query('INSERT INTO stock_counts (warehouse_id,product_id,expected_quantity,counted_quantity,variance,notes,created_by) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id', [body.string('warehouseId'), body.string('productId'), body.number('expectedQuantity'), body.number('countedQuantity'), variance, body.optionalString('notes'), actor.id])).rows[0].id;
            if (variance !== 0)
                await postInventoryMovement(client, { warehouseId: body.string('warehouseId'), productId: body.string('productId'), unitId: product.inventory_unit_id, quantity: Math.abs(variance), direction: variance > 0 ? 'IN' : 'OUT', movementType: 'CYCLE_COUNT', actorId: actor.id, referenceType: 'stock_count', referenceId: id, batchId: body.optionalString('batchId') });
        }
        else if (action === 'stock-reserve') {
            assertStockQuantityForUnit(body.number('quantity'), product);
            if (Number((Number(balance.quantity) - Number(balance.reserved_quantity)).toFixed(6)) < body.number('quantity'))
                throw new Error('VALIDATION:Insufficient available stock to reserve.');
            await client.query('UPDATE inventory_balances SET reserved_quantity=reserved_quantity+$2,updated_at=now() WHERE id=$1', [balance.id, body.number('quantity')]);
            id = (await client.query('INSERT INTO inventory_reservations (warehouse_id,product_id,quantity,reference,created_by) VALUES ($1,$2,$3,$4,$5) RETURNING id', [body.string('warehouseId'), body.string('productId'), body.number('quantity'), body.string('reference'), actor.id])).rows[0].id;
        }
        else {
            await client.query('UPDATE inventory_balances SET reserved_quantity=reserved_quantity-$2,updated_at=now() WHERE id=$1', [balance.id, Number(reservation.quantity)]);
            await client.query("UPDATE inventory_reservations SET status='RELEASED',released_at=now() WHERE id=$1", [body.string('id')]);
            id = body.string('id');
        }
    }
    else {
        throw new Error('Unknown server action operation.');
    }
    return { id };
}
