import { readJsonObject } from '@/lib/server/http';
import { postSaleReturn, approveSaleReturn, voidSaleReturn } from '@/lib/domain/sale-returns';
import { NextResponse } from 'next/server';
import { assertActorBranch, requirePermission } from '@/lib/server/auth';
import { query } from '@/lib/server/db';
import { assertSameOrigin, jsonError } from '@/lib/server/http';
import { optionalUuid } from '@/lib/domain/request-validation';

export async function GET(request: Request) {
  try {
    const actor = await requirePermission('sales.view');
    const url = new URL(request.url);
    const search = url.searchParams.get('q')?.trim() ?? '';
    const mode = url.searchParams.get('mode')?.trim() ?? '';
    const requestedBranch = optionalUuid(url.searchParams.get('branchId'), 'Branch');
    if (requestedBranch) assertActorBranch(actor, requestedBranch);
    const branchId = actor.branchId ?? requestedBranch;

    // If searching for a specific sale to create a return from (mode is not 'list')
    if (search && mode !== 'list') {
      const result = await query(`SELECT s.id, s.sale_number AS "saleNumber", s.branch_id AS "branchId",
          s.warehouse_id AS "warehouseId", s.channel, s.total::numeric AS total,
          s.completed_at AS "completedAt", b.name AS branch
        FROM sales s JOIN branches b ON b.id = s.branch_id
        WHERE s.status IN ('COMPLETED','RETURNED') AND UPPER(s.sale_number) = UPPER($1)
          AND ($2::uuid IS NULL OR s.branch_id = $2)
        ORDER BY s.completed_at DESC LIMIT 1`, [search.slice(0, 100), branchId]);
      const sales = await Promise.all(result.rows.map(async sale => {
        const items = await query(`SELECT si.id AS "saleItemId", p.name, p.sku AS code,si.bundle_snapshot AS "bundleSnapshot",
            ((COALESCE(p.device_details->>'serial','')<>'' OR COALESCE(p.device_details->>'imei1','')<>'' OR COALESCE(p.device_details->>'imei2','')<>'') OR
              (si.bundle_snapshot AND EXISTS (SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(si.recipe_snapshot)='array' THEN si.recipe_snapshot ELSE '[]'::jsonb END) c
                JOIN products bp ON bp.id=(c->>'productId')::uuid WHERE COALESCE(bp.device_details->>'serial','')<>'' OR COALESCE(bp.device_details->>'imei1','')<>'' OR COALESCE(bp.device_details->>'imei2','')<>''))) AS "identifiedDevice",
            CASE WHEN si.bundle_snapshot THEN COALESCE((SELECT jsonb_agg(jsonb_build_object('name',bp.name,'quantity',c->>'quantity'))
              FROM jsonb_array_elements(CASE WHEN jsonb_typeof(si.recipe_snapshot)='array' THEN si.recipe_snapshot ELSE '[]'::jsonb END) c JOIN products bp ON bp.id=(c->>'productId')::uuid),'[]'::jsonb) ELSE '[]'::jsonb END AS "bundleComponents",
            si.quantity::numeric AS quantity, si.unit_price::numeric AS "unitPrice",
            si.line_total::numeric AS "lineTotal", si.unit_id AS "unitId",
            COALESCE(SUM(CASE WHEN r.status = 'COMPLETED' THEN ri.quantity ELSE 0 END), 0)::numeric AS "returnedQuantity"
          FROM sale_items si JOIN products p ON p.id = si.product_id
          LEFT JOIN return_items ri ON ri.sale_item_id = si.id
          LEFT JOIN returns r ON r.id = ri.return_id AND r.status = 'COMPLETED'
          WHERE si.sale_id = $1
          GROUP BY si.id, p.name, p.sku,p.device_details
          ORDER BY p.name`, [sale.id]);
        return { ...sale, items: items.rows };
      }));
      return NextResponse.json({ sales });
    }

    // Otherwise, return the returns list (for Under Review & History)
    const statusParam = url.searchParams.get('status')?.trim() || null;
    const filterText = (mode === 'list' && search) ? search : (url.searchParams.get('filter')?.trim() || null);

    const returnsResult = await query(`
      SELECT r.id, r.return_number AS "returnNumber", r.sale_id AS "saleId",
             s.sale_number AS "saleNumber", r.branch_id AS "branchId", b.name AS branch,
             r.warehouse_id AS "warehouseId", w.name AS warehouse,
             r.status, r.total::numeric AS total, r.refund_method AS "refundMethod",
             r.credit_total::numeric AS "creditTotal", r.refund_total::numeric AS "refundTotal",
             r.notes, r.created_at AS "createdAt",
             COALESCE(u.display_name, u.username, 'النظام') AS "cashier",
             COALESCE((
               SELECT jsonb_agg(jsonb_build_object(
                 'id', ri.id,
                 'productName', p.name,
                 'code', p.sku,
                 'quantity', ri.quantity::numeric,
                 'amount', ri.amount::numeric,
                 'condition', ri.condition
               ))
               FROM return_items ri
               JOIN products p ON p.id = ri.product_id
               WHERE ri.return_id = r.id
             ), '[]'::jsonb) AS items
      FROM returns r
      JOIN sales s ON s.id = r.sale_id
      JOIN branches b ON b.id = r.branch_id
      JOIN warehouses w ON w.id = r.warehouse_id
      LEFT JOIN users u ON u.id = r.created_by
      WHERE ($1::uuid IS NULL OR r.branch_id = $1)
        AND ($2::text IS NULL OR $2 = 'all' OR r.status = $2)
        AND (
          $3::text IS NULL OR
          r.return_number ILIKE '%' || $3 || '%' OR
          s.sale_number ILIKE '%' || $3 || '%' OR
          COALESCE(u.display_name, '') ILIKE '%' || $3 || '%' OR
          COALESCE(r.notes, '') ILIKE '%' || $3 || '%'
        )
      ORDER BY r.created_at DESC
      LIMIT 200
    `, [branchId, statusParam, filterText]);

    return NextResponse.json({ returns: returnsResult.rows, sales: [] });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    const actor = await requirePermission('sales.return');
    assertSameOrigin(request);
    return NextResponse.json(await postSaleReturn(await readJsonObject(request), actor), { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const actor = await requirePermission('sales.return');
    assertSameOrigin(request);
    const body = await readJsonObject(request);
    const action = body.action;
    if (action === 'approve') {
      return NextResponse.json(await approveSaleReturn(body, actor));
    } else if (action === 'void') {
      return NextResponse.json(await voidSaleReturn(body, actor));
    }
    throw new Error('VALIDATION:إجراء غير صالح. يجب اختيار اعتماد أو إلغاء.');
  } catch (error) {
    return jsonError(error);
  }
}
