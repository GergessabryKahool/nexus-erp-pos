import { NextResponse } from 'next/server';
import { query } from '@/lib/server/db';
import { assertActorBranch, requireAnyPermission, AuthorizationError } from '@/lib/server/auth';
import { jsonError, requiredUuid } from '@/lib/server/http';
import { getPublicBrandingSafe } from '@/lib/server/branding';
import { getApplicationSettingsSafe } from '@/lib/server/application-settings';

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const actor = await requireAnyPermission('sales.view', 'sales.create');
    const { id } = await context.params;
    const sale = (await query('SELECT s.*, b.name AS branch_name, c.name AS customer_name FROM sales s JOIN branches b ON b.id=s.branch_id LEFT JOIN customers c ON c.id=s.customer_id WHERE s.id=$1', [requiredUuid(id, 'Sale')])).rows[0];
    if (!sale) return NextResponse.json({ error: 'Invoice not found.' }, { status: 404 });
    assertActorBranch(actor, sale.branch_id);
    if (!actor.permissions.includes('system.admin') && !actor.permissions.includes('sales.view') && sale.created_by !== actor.id) {
      throw new AuthorizationError('You may only print sales you created.');
    }
    const [items, payments, branding, currentAppSettings] = await Promise.all([
      query(`SELECT si.*, COALESCE(si.product_name, p.name) AS name, COALESCE(si.sku_snapshot, p.sku) AS sku, COALESCE(si.unit_name, u.name) AS unit,
        p.device_details AS "deviceDetails",
        si.device_scan AS "deviceScan",
        CASE WHEN si.bundle_snapshot THEN COALESCE((SELECT jsonb_agg(jsonb_build_object('name', cp.name, 'quantity', c->>'quantity')) FROM jsonb_array_elements(CASE WHEN jsonb_typeof(si.recipe_snapshot)='array' THEN si.recipe_snapshot ELSE '[]'::jsonb END) c JOIN products cp ON cp.id=(c->>'productId')::uuid), '[]'::jsonb) ELSE '[]'::jsonb END AS bundle_components
        FROM sale_items si JOIN products p ON p.id=si.product_id JOIN units u ON u.id=si.unit_id WHERE si.sale_id=$1 ORDER BY si.id`, [sale.id]),
      query("SELECT method, amount, CASE WHEN method='GIFT' THEN g.masked_code ELSE p.reference END AS reference FROM sale_payments p LEFT JOIN gift_cards g ON g.id=p.gift_card_id WHERE p.sale_id=$1 ORDER BY p.id", [sale.id]),
      getPublicBrandingSafe(),
      getApplicationSettingsSafe(),
    ]);
    const settings = sale.receipt_settings || {};
    const showLogo = settings.showLogoOnReceipts !== undefined ? settings.showLogoOnReceipts !== false : branding.showLogoOnReceipts;
    return NextResponse.json({
      id: sale.sale_number,
      serverId: sale.id,
      date: sale.completed_at || sale.created_at,
      company: settings.company || 'Nexus POS',
      logoUrl: showLogo ? branding.logoUrl : null,
      taxNumber: settings.taxNumber || currentAppSettings.taxNumber || '',
      commercialRegister: settings.commercialRegister || currentAppSettings.commercialRegister || '',
      companyPhone: settings.phone || currentAppSettings.phone || '',
      companyAddress: settings.address || currentAppSettings.address || '',
      customer: sale.customer_name || 'عميل نقدي / Cash customer',
      branch: sale.branch_name,
      channel: sale.channel,
      status: sale.status,
      payment: payments.rows.map(row => `${row.method} ${Number(row.amount).toFixed(2)}`).join(' + '),
      paymentRef: payments.rows.map(row => row.reference).filter(Boolean).join(' / '),
      total: Number(sale.total),
      subtotal: Number(sale.subtotal),
      discount: Number(sale.discount_total),
      vat: Number(sale.tax_total),
      tip: Number(sale.tip_total),
      shipping: Number(sale.shipping_total || 0),
      note: sale.notes || '',
      footer: settings.receiptFooter || 'شكرًا لزيارتكم',
      items: items.rows.map(item => ({
        name: item.name,
        sku: item.sku,
        quantity: Number(item.quantity),
        unit: item.unit,
        unitPrice: Number(item.unit_price),
        discount: Number(item.discount_total),
        taxRate: Number(item.quantity) * Number(item.unit_price) - Number(item.discount_total) > 0 ? Number(item.tax_total) / (Number(item.quantity) * Number(item.unit_price) - Number(item.discount_total)) * 100 : 0,
        total: Number(item.line_total),
        bundleComponents: item.bundle_components,
        deviceDetails: item.deviceDetails,
        deviceScan: item.deviceScan
      }))
    });
  } catch (error) {
    return jsonError(error);
  }
}
