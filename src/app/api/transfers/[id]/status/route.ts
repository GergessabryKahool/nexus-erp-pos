import { readJsonObject } from '@/lib/server/http';
import { NextResponse } from 'next/server';
import { assertWarehouseAccess, requirePermission } from '@/lib/server/auth';
import { query } from '@/lib/server/db';
import { assertSameOrigin, jsonError, requiredString, requiredUuid } from '@/lib/server/http';
import { transitionTransfer } from '@/lib/domain/transfers';
import { inputRecord } from '@/lib/domain/online';

const permissionForStatus: Record<string, 'transfers.approve' | 'transfers.dispatch' | 'transfers.receive' | 'transfers.create'> = {
  PENDING_APPROVAL: 'transfers.create', APPROVED: 'transfers.approve', REJECTED: 'transfers.approve', LOADED: 'transfers.dispatch', IN_TRANSIT: 'transfers.dispatch', RECEIVED: 'transfers.receive', CANCELLED: 'transfers.create'
};

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(request);
    const body = inputRecord(await readJsonObject(request));
    const status = requiredString(body.status, 'Status');
    if (!Object.hasOwn(permissionForStatus, status)) throw new Error('VALIDATION:Unknown transfer status.');
    const actor = await requirePermission(permissionForStatus[status]);
    const { id } = await context.params;
    requiredUuid(id,'Transfer');
    const transfer = (await query('SELECT source_warehouse_id, destination_warehouse_id FROM stock_transfers WHERE id = $1', [id])).rows[0];
    if (!transfer) throw new Error('VALIDATION:Transfer was not found.');
    await assertWarehouseAccess(actor, status === 'RECEIVED' ? transfer.destination_warehouse_id : transfer.source_warehouse_id);
    return NextResponse.json(await transitionTransfer(id, status, actor.id, body.requestKey === undefined ? undefined : requiredUuid(body.requestKey,'Request key')));
  } catch (error) { return jsonError(error); }
}
