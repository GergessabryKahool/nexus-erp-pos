import { readJsonObject } from '@/lib/server/http';
import { NextResponse } from 'next/server';
import { query } from '@/lib/server/db';
import { assertActorBranch, requirePermission } from '@/lib/server/auth';
import { assertSameOrigin, jsonError, requiredString, requiredUuid } from '@/lib/server/http';
import { releaseRestaurantTable } from '@/lib/domain/restaurant';

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const actor = await requirePermission('restaurant.tables');
    assertSameOrigin(request);
    const body: unknown = await readJsonObject(request);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      throw new Error('VALIDATION:Invalid restaurant table request.');
    }
    if (requiredString((body as Record<string, unknown>).status, 'Status') !== 'AVAILABLE') {
      throw new Error('VALIDATION:Only releasing a table is supported.');
    }
    const { id } = await context.params;
    const tableId = requiredUuid(id, 'Restaurant table');
    const table = await query<{ branch_id: string }>(
      'SELECT branch_id FROM restaurant_tables WHERE id = $1',
      [tableId],
    );
    if (!table.rows[0]) throw new Error('VALIDATION:Restaurant table was not found.');
    assertActorBranch(actor, table.rows[0].branch_id);
    return NextResponse.json(await releaseRestaurantTable(tableId, actor.id));
  } catch (error) {
    return jsonError(error);
  }
}
