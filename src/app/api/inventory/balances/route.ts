import { NextResponse } from 'next/server';
import { assertActorBranch, requirePermission } from '@/lib/server/auth';
import { query } from '@/lib/server/db';
import { jsonError } from '@/lib/server/http';
import { optionalUuid } from '@/lib/domain/request-validation';

export async function GET(request: Request) {
  try {
    const actor = await requirePermission('inventory.view');
    const params = new URL(request.url).searchParams;
    const requestedBranchId = optionalUuid(params.get('branchId'), 'Branch');
    const branchId = requestedBranchId || actor.branchId;
    if (branchId) assertActorBranch(actor, branchId);
    const rows = await query(`SELECT p.id,p.sku,p.name,p.min_stock AS "minStock",p.reorder_level AS "reorderLevel",COALESCE(s.available,0) AS available
      FROM products p LEFT JOIN LATERAL (SELECT SUM(b.quantity-b.reserved_quantity) AS available FROM inventory_balances b JOIN warehouses w ON w.id=b.warehouse_id WHERE b.product_id=p.id AND ($1::uuid IS NULL OR w.branch_id=$1)) s ON true
      WHERE p.archived_at IS NULL AND p.track_inventory AND ($2::boolean=false OR (p.min_stock>0 AND COALESCE(s.available,0)<=p.min_stock)) ORDER BY p.name LIMIT 500`, [branchId, params.get('low') === 'true']);
    return NextResponse.json({ balances: rows.rows });
  } catch (error) { return jsonError(error); }
}
