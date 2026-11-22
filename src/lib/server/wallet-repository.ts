import type { PoolClient } from 'pg';
import { query } from '@/lib/server/db';
import { parseEgyptianWalletSms } from '@/lib/domain/wallet-validation';
import type { CreateTransferInput, IncomingWalletSms, ParsedSms, WalletTransferRow, WalletTransferStatus } from '@/lib/domain/wallet-types';

const fields = `t.id,t.provider,t.merchant_phone,t.sender_phone,t.amount,t.reference_number,t.status,
  t.sale_id,t.online_order_id,t.notes,t.verified_at,t.verified_by,t.created_at,
  COALESCE(s.branch_id,o.branch_id) AS branch_id,o.order_number AS online_order_number,
  s.sale_number AS pos_sale_number,u.display_name AS verified_by_name`;
const joins = `LEFT JOIN sales s ON s.id=t.sale_id LEFT JOIN online_orders o ON o.id=t.online_order_id
  LEFT JOIN users u ON u.id=t.verified_by`;
const consistentBranches = '(s.branch_id IS NULL OR o.branch_id IS NULL OR s.branch_id=o.branch_id)';

export async function lockWalletResource(client: PoolClient, key: string): Promise<void> {
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [`wallet:${key}`]);
}

export async function walletTarget(client: PoolClient, input: CreateTransferInput) {
  const result = input.saleId
    ? await client.query<{ branch_id: string; amount: string; status: string }>(
      `SELECT s.branch_id,s.status,COALESCE((SELECT SUM(p.amount) FROM sale_payments p WHERE p.sale_id=s.id AND p.method='WALLET'),0) AS amount
       FROM sales s WHERE s.id=$1 FOR UPDATE OF s`, [input.saleId])
    : await client.query<{ branch_id: string; amount: string; status: string }>(
      'SELECT branch_id,total AS amount,status FROM online_orders WHERE id=$1 FOR UPDATE', [input.onlineOrderId]);
  return result.rows[0] ?? null;
}

export async function walletTransfer(client: PoolClient, id: string, lock = false): Promise<WalletTransferRow | null> {
  const result = await client.query<WalletTransferRow>(`SELECT ${fields} FROM wallet_transfers t ${joins}
    WHERE t.id=$1 AND ${consistentBranches}${lock ? ' FOR UPDATE OF t' : ''}`, [id]);
  return result.rows[0] ?? null;
}

export async function walletTransferForTarget(client: PoolClient, input: CreateTransferInput): Promise<WalletTransferRow | null> {
  const result = await client.query<{ id: string }>(`SELECT id FROM wallet_transfers
    WHERE status IN ('PENDING','CONFIRMED')
      AND (($1::uuid IS NOT NULL AND sale_id=$1) OR ($2::uuid IS NOT NULL AND online_order_id=$2))
    ORDER BY created_at,id LIMIT 1 FOR UPDATE`, [input.saleId ?? null, input.onlineOrderId ?? null]);
  return result.rows[0] ? walletTransfer(client, result.rows[0].id) : null;
}

export async function referenceAlreadyUsed(client: PoolClient, merchant: string, provider: string, reference: string): Promise<boolean> {
  const result = await client.query("SELECT 1 FROM wallet_transfers WHERE status IN ('PENDING','CONFIRMED') AND merchant_phone=$1 AND provider=$2 AND upper(reference_number)=$3 LIMIT 1", [merchant, provider, reference]);
  return Boolean(result.rowCount);
}

export async function insertWalletTransfer(client: PoolClient, input: CreateTransferInput, merchant: string, actorId: string, confirmed: boolean, rawSms?: string): Promise<string> {
  const result = await client.query<{ id: string }>(`INSERT INTO wallet_transfers
    (provider,merchant_phone,sender_phone,amount,reference_number,status,sale_id,online_order_id,notes,verified_at,verified_by,sms_raw_text)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,CASE WHEN $10 THEN now() ELSE NULL END,$11,$12) RETURNING id`,
  [input.provider, merchant, input.senderPhone, input.amount, input.referenceNumber ?? null, confirmed ? 'CONFIRMED' : 'PENDING',
    input.saleId ?? null, input.onlineOrderId ?? null, input.notes ?? null, confirmed, input.confirmed ? actorId : null, rawSms ?? null]);
  return result.rows[0].id;
}

export async function setWalletStatus(client: PoolClient, id: string, status: WalletTransferStatus, actorId: string | null, notes?: string, sms?: string): Promise<void> {
  await client.query(`UPDATE wallet_transfers SET status=$2,verified_at=now(),verified_by=$3,
    notes=COALESCE($4,notes),sms_raw_text=COALESCE($5,sms_raw_text),updated_at=now() WHERE id=$1`,
  [id, status, actorId, notes ?? null, sms ?? null]);
}

export async function walletAudit(client: PoolClient, actorId: string | null, id: string, action: string, status: WalletTransferStatus): Promise<void> {
  await client.query(`INSERT INTO audit_logs(user_id,action,entity_type,entity_id,after_data)
    VALUES($1,$2,'wallet_transfer',$3,$4::jsonb)`, [actorId, action, id, JSON.stringify({ status })]);
}

export async function findUnmatchedWalletAlert(client: PoolClient, phone: string, input: CreateTransferInput) {
  const result = await client.query<{ id: string; body: string; sender: string }>(`SELECT id,body,sender FROM received_sms_alerts
    WHERE matched_transfer_id IS NULL AND phone=$1 AND extracted_amount=$2 AND upper(extracted_reference)=$3
    ORDER BY created_at,id LIMIT 2 FOR UPDATE`, [phone, input.amount, input.referenceNumber]);
  return result.rows;
}

export async function matchWalletAlert(client: PoolClient, alertId: string, transferId: string): Promise<void> {
  await client.query('UPDATE received_sms_alerts SET matched_transfer_id=$2 WHERE id=$1 AND matched_transfer_id IS NULL', [alertId, transferId]);
}

export async function existingWalletAlert(client: PoolClient, sms: IncomingWalletSms) {
  const result = await client.query<{ id: string; matched_transfer_id: string | null }>(`SELECT id,matched_transfer_id FROM received_sms_alerts
    WHERE phone=$1 AND sender=$2 AND body=$3 ORDER BY created_at,id LIMIT 1 FOR UPDATE`, [sms.phone, sms.sender, sms.body]);
  return result.rows[0] ?? null;
}

export async function alertReferenceAlreadyMatched(client: PoolClient, phone: string, parsed: ParsedSms): Promise<boolean> {
  const result = await client.query<{ body: string; sender: string }>(`SELECT body,sender FROM received_sms_alerts
    WHERE phone=$1 AND upper(extracted_reference)=$2 AND matched_transfer_id IS NOT NULL LIMIT 20`, [phone, parsed.reference]);
  return result.rows.some(row => parseEgyptianWalletSms(`${row.sender} ${row.body}`).provider === parsed.provider);
}

export async function pendingWalletMatches(client: PoolClient, sms: IncomingWalletSms, parsed: ParsedSms, branchId: string | null): Promise<WalletTransferRow[]> {
  const result = await client.query<WalletTransferRow>(`SELECT ${fields} FROM wallet_transfers t ${joins}
    WHERE t.status='PENDING' AND t.merchant_phone=$1 AND t.provider=$2 AND t.amount=$3
      AND upper(t.reference_number)=$4 AND ($5::uuid IS NULL OR COALESCE(s.branch_id,o.branch_id)=$5)
      AND COALESCE(s.branch_id,o.branch_id) IS NOT NULL AND ${consistentBranches}
      AND (t.sender_phone='' OR $6::text IS NULL OR t.sender_phone=$6)
    ORDER BY t.created_at,t.id LIMIT 2`, [sms.phone, parsed.provider, parsed.amount, parsed.reference, branchId, parsed.senderPhone]);
  return result.rows;
}

export async function insertWalletAlert(client: PoolClient, sms: IncomingWalletSms, parsed: ParsedSms, transferId: string | null): Promise<void> {
  await client.query(`INSERT INTO received_sms_alerts(phone,sender,body,extracted_amount,extracted_sender_phone,extracted_reference,matched_transfer_id)
    VALUES($1,$2,$3,$4,$5,$6,$7)`, [sms.phone, sms.sender, sms.body, parsed.amount, parsed.senderPhone, parsed.reference, transferId]);
}

export async function selectWalletTransfers(branchId: string | null, limit: number, offset: number): Promise<WalletTransferRow[]> {
  const result = await query<WalletTransferRow>(`SELECT ${fields} FROM wallet_transfers t ${joins}
    WHERE ($1::uuid IS NULL OR COALESCE(s.branch_id,o.branch_id)=$1)
      AND COALESCE(s.branch_id,o.branch_id) IS NOT NULL AND ${consistentBranches}
    ORDER BY t.created_at DESC,t.id DESC LIMIT $2 OFFSET $3`, [branchId, limit, offset]);
  return result.rows;
}
