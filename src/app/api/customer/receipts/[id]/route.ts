import { NextResponse } from 'next/server';
import { customerIdentity } from '@/lib/server/customer-portal';
import { enforceApplicationLicense } from '@/lib/security/license';
import { query } from '@/lib/server/db';
import { jsonError, requiredUuid } from '@/lib/server/http';

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const identity = await customerIdentity(request);
    if (!identity) return NextResponse.json({ error: 'Authentication required.' }, { status: 401, headers: { 'Cache-Control': 'no-store' } });
    const { id } = await context.params;
    const saleId = requiredUuid(id, 'الفاتورة');
    await enforceApplicationLicense();
    const result = await query(
      `SELECT s.id,s.sale_number,s.completed_at,s.total,b.name AS branch_name,
              s.receipt_settings->>'company' AS company,s.receipt_settings->>'receiptFooter' AS receipt_footer,
              COALESCE((SELECT json_agg(json_build_object('id',i.id,'product_name',i.product_name,'quantity',i.quantity,
                'unit_name',i.unit_name,'unit_price',i.unit_price,'line_total',i.line_total) ORDER BY i.id)
                FROM sale_items i WHERE i.sale_id=s.id),'[]') AS items,
              COALESCE((SELECT json_agg(json_build_object('method',p.method,'amount',p.amount) ORDER BY p.created_at)
                FROM sale_payments p WHERE p.sale_id=s.id),'[]') AS payments
       FROM sales s JOIN customers c ON c.id=s.customer_id JOIN branches b ON b.id=s.branch_id
       WHERE s.id=$1 AND c.phone_normalized=$2 AND c.active AND s.status='COMPLETED'`,
      [saleId, identity.phone_normalized]
    );
    if (!result.rowCount) return NextResponse.json({ error: 'الفاتورة غير متاحة.' }, { status: 404, headers: { 'Cache-Control': 'no-store' } });
    return NextResponse.json(result.rows[0], { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) { return jsonError(error); }
}
