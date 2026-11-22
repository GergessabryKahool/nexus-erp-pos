import { createHash } from 'node:crypto';
import type { PoolClient } from 'pg';
import { transaction } from '@/lib/server/db';
import { assertActorBranch, AuthorizationError, type Actor } from '@/lib/server/auth';
import { ConflictError } from '@/lib/server/errors';
import { broadcastRealtimeEvent } from '@/lib/server/realtime-events';
import { postJournal } from '@/lib/domain/ledger';
import * as repository from '@/lib/server/wallet-repository';
import { DEFAULT_MERCHANT_PHONE } from '@/lib/wallet-constants';
import { parseEgyptianWalletSms, parseIncomingWalletSms, parseWalletAction, parseWalletCreate, parseWalletPage, primaryMerchantPhone } from '@/lib/domain/wallet-validation';
import type { CreateTransferInput, IncomingWalletSms, WalletTransferRow, WalletTransferStatus } from '@/lib/domain/wallet-types';

export { DEFAULT_MERCHANT_PHONE, parseEgyptianWalletSms };
export type { WalletProvider, WalletTransferStatus, ParsedSms } from '@/lib/domain/wallet-types';

export const walletReadPermissions = ['cash.view', 'accounting.view', 'accounting.reconcile', 'online.finance'] as const;
export const walletCreatePermissions = ['sales.create', 'online.create', 'online.finance'] as const;
export const walletVerifyPermissions = ['accounting.reconcile', 'online.finance'] as const;

export function assertWalletPermission(actor: Actor, permissions: readonly string[]): void {
  if (!actor.permissions.includes('system.admin') && !permissions.some(permission => actor.permissions.includes(permission))) {
    throw new AuthorizationError('You do not have permission for this operation.');
  }
}

function assertTransferAccess(actor: Actor, transfer: WalletTransferRow | null): asserts transfer is WalletTransferRow {
  if (!transfer?.branch_id) throw new Error('VALIDATION:Wallet transfer was not found.');
  assertActorBranch(actor, transfer.branch_id);
}

export function sameWalletRequest(existing: WalletTransferRow, input: CreateTransferInput): boolean {
  return existing.provider === input.provider && Number(existing.amount) === input.amount
    && (existing.reference_number?.toUpperCase() ?? '') === (input.referenceNumber ?? '')
    && existing.sender_phone === input.senderPhone && existing.sale_id === (input.saleId ?? null)
    && existing.online_order_id === (input.onlineOrderId ?? null);
}

export function nextWalletStatus(current: WalletTransferStatus, action: 'CONFIRM' | 'REJECT'): WalletTransferStatus {
  const next = action === 'CONFIRM' ? 'CONFIRMED' : 'REJECTED';
  if (current !== 'PENDING' && current !== next) throw new ConflictError('Wallet transfer has already been finalized.');
  return next;
}

export function publishWalletTransfer(transfer: WalletTransferRow): void {
  broadcastRealtimeEvent({ type: `payment:${transfer.status.toLowerCase()}`,
    payload: { transferId: transfer.id, status: transfer.status, branchId: transfer.branch_id } });
}

function transferInput(transfer: WalletTransferRow): CreateTransferInput {
  return { provider: transfer.provider, amount: Number(transfer.amount), senderPhone: transfer.sender_phone,
    referenceNumber: transfer.reference_number ?? undefined, saleId: transfer.sale_id ?? undefined,
    onlineOrderId: transfer.online_order_id ?? undefined, confirmed: false };
}

async function lockPayableTarget(client: PoolClient, input: CreateTransferInput, actor?: Actor, allowReturned = false): Promise<void> {
  await repository.lockWalletResource(client, `target:${input.saleId ?? input.onlineOrderId}`);
  const target = await repository.walletTarget(client, input);
  if (!target) throw new Error('VALIDATION:Linked sale or order was not found.');
  if (actor) assertActorBranch(actor, target.branch_id);
  const blockedStatuses = allowReturned ? ['VOID', 'CANCELLED'] : ['VOID', 'RETURNED', 'CANCELLED'];
  if (blockedStatuses.includes(target.status)) throw new ConflictError('Linked sale or order is no longer payable.');
  if (Math.abs(Number(target.amount) - input.amount) > 0.00001) throw new Error('VALIDATION:Transfer amount must equal the linked wallet payment or order total.');
}

/** One transfer per linked sale/order is the natural idempotency key. */
export async function createPendingWalletTransfer(value: unknown, actor: Actor, existingClient?: PoolClient): Promise<WalletTransferRow> {
  assertWalletPermission(actor, walletCreatePermissions);
  const input = parseWalletCreate(value);
  assertWalletPermission(actor, input.saleId ? ['sales.create'] : ['online.create', 'online.finance']);
  if (input.confirmed) assertWalletPermission(actor, walletVerifyPermissions);
  const work = async (client: PoolClient) => {
    const merchantPhone = input.merchantPhone || primaryMerchantPhone();
    // Consistent lock order: receiving reference, target, row.
    if (input.referenceNumber) await repository.lockWalletResource(client, `reference:${merchantPhone}:${input.provider}:${input.referenceNumber}`);
    await lockPayableTarget(client, input, actor);
    const existing = await repository.walletTransferForTarget(client, input);
    if (existing) {
      assertTransferAccess(actor, existing);
      if (!sameWalletRequest(existing, input)) throw new ConflictError('A different wallet transfer already exists for this sale or order.');
      return existing;
    }
    if (input.referenceNumber && await repository.referenceAlreadyUsed(client, merchantPhone, input.provider, input.referenceNumber)) {
      throw new ConflictError('Payment reference has already been recorded.');
    }
    const alerts = input.referenceNumber ? await repository.findUnmatchedWalletAlert(client, merchantPhone, input) : [];
    const alert = alerts.length === 1 ? alerts[0] : undefined;
    const parsed = alert ? parseEgyptianWalletSms(`${alert.sender} ${alert.body}`) : null;
    const autoMatched = Boolean(alert && parsed?.amount === input.amount && parsed.provider === input.provider
      && parsed.reference === input.referenceNumber && (!input.senderPhone || !parsed.senderPhone || parsed.senderPhone === input.senderPhone));
    const id = await repository.insertWalletTransfer(client, input, merchantPhone, actor.id, input.confirmed || autoMatched, autoMatched ? alert?.body : undefined);
    if (autoMatched && alert) await repository.matchWalletAlert(client, alert.id, id);
    const created = await repository.walletTransfer(client, id);
    if (!created) throw new Error('Wallet transfer could not be read after creation.');
    await repository.walletAudit(client, actor.id, id, 'WALLET_TRANSFER_CREATED', created.status);
    return created;
  };
  const transfer = existingClient ? await work(existingClient) : await transaction(work);
  // A composing transaction must publish only after its own COMMIT succeeds.
  if (!existingClient) publishWalletTransfer(transfer);
  return transfer;
}

/** The caller authenticates either the webhook secret or a finance-authorized actor. */
export async function recordIncomingSmsAlert(value: IncomingWalletSms, actor?: Actor) {
  if (actor) assertWalletPermission(actor, walletVerifyPermissions);
  const sms = parseIncomingWalletSms(value);
  const parsed = parseEgyptianWalletSms(`${sms.sender} ${sms.body}`);
  const result = await transaction(async client => {
    if (parsed.reference) await repository.lockWalletResource(client, `reference:${sms.phone}:${parsed.provider}:${parsed.reference}`);
    await repository.lockWalletResource(client, `sms:${createHash('sha256').update(JSON.stringify(sms)).digest('hex')}`);
    const prior = await repository.existingWalletAlert(client, sms);
    if (prior?.matched_transfer_id) {
      const transfer = await repository.walletTransfer(client, prior.matched_transfer_id);
      if (actor) assertTransferAccess(actor, transfer);
      return { matched: Boolean(transfer), transfer, extracted: parsed };
    }
    const used = parsed.reference ? await repository.alertReferenceAlreadyMatched(client, sms.phone, parsed) : false;
    const matches = !used && parsed.amount && parsed.reference
      ? await repository.pendingWalletMatches(client, sms, parsed, actor?.branchId ?? null) : [];
    let transfer = matches.length === 1 ? matches[0] : null;
    if (actor && !transfer) throw new Error('VALIDATION:No unique pending transfer matches this incoming reference, provider and amount.');
    if (transfer) {
      if (actor) assertTransferAccess(actor, transfer);
      await lockPayableTarget(client, transferInput(transfer), actor);
      transfer = await repository.walletTransfer(client, transfer.id, true);
      if (!transfer || transfer.status !== 'PENDING') throw new ConflictError('Wallet transfer has already been finalized.');
      await repository.setWalletStatus(client, transfer.id, 'CONFIRMED', actor?.id ?? null, undefined, sms.body);
      await repository.walletAudit(client, actor?.id ?? null, transfer.id, 'WALLET_SMS_MATCHED', 'CONFIRMED');
    }
    if (prior) {
      if (transfer) await repository.matchWalletAlert(client, prior.id, transfer.id);
    } else {
      await repository.insertWalletAlert(client, sms, parsed, transfer?.id ?? null);
    }
    return { matched: Boolean(transfer), transfer: transfer ? { ...transfer, status: 'CONFIRMED' as const } : null, extracted: parsed };
  });
  if (result.transfer) publishWalletTransfer(result.transfer);
  return { matched: result.matched, extracted: result.extracted };
}

async function reconcileRejectedTransfer(client: PoolClient, transfer: WalletTransferRow, actor: Actor, notes?: string): Promise<void> {
  const transferAmount = Number(transfer.amount);
  let branchId = transfer.branch_id;
  if (transfer.sale_id) {
    const sale = (await client.query<{ id: string; branch_id: string; customer_id: string | null; sale_number: string; status: string }>(
      'SELECT id, branch_id, customer_id, sale_number, status FROM sales WHERE id=$1 FOR UPDATE', [transfer.sale_id],
    )).rows[0];
    if (sale) {
      branchId = sale.branch_id;
      if (['COMPLETED', 'RETURNED'].includes(sale.status) && transferAmount > 0) {
        let debitCode = 'SYS-WALLET-DISPUTED';
        if (sale.customer_id) {
          debitCode = 'SYS-AR';
          await client.query(
            `INSERT INTO customer_invoices(invoice_number, customer_id, branch_id, sale_id, invoice_date, due_date, total, paid_total, status, created_by)
             VALUES($1, $2, $3, $4, (now() AT TIME ZONE 'Africa/Cairo')::date, (now() AT TIME ZONE 'Africa/Cairo')::date, $5, 0, 'UNPAID', $6)`,
            [`WAL-REJ-${transfer.id.slice(0, 8).toUpperCase()}`, sale.customer_id, sale.branch_id, sale.id, transferAmount, actor.id],
          );
        } else {
          const disputed = await client.query("SELECT 1 FROM accounts WHERE code='SYS-WALLET-DISPUTED' AND active");
          if (!disputed.rowCount) debitCode = 'SYS-CASH-VAR';
        }
        await postJournal(client, {
          branchId: sale.branch_id,
          actorId: actor.id,
          source: 'wallet-transfer-rejection',
          sourceId: transfer.id,
          memo: `رفض تحويل محفظة للفاتورة ${sale.sale_number}${notes ? `: ${notes}` : ''}`,
          lines: [
            { code: debitCode, debit: transferAmount },
            { code: 'SYS-WALLET', credit: transferAmount },
          ],
        });
      }
    }
  }
  await client.query(
    `INSERT INTO notifications(user_id, severity, title, body, entity_type, entity_id)
     SELECT u.id, 'CRITICAL', 'تم رفض تحويل محفظة مرتبط بعملية بيع',
       $2, 'wallet_transfer', $3
     FROM users u
     WHERE u.active
       AND (u.branch_id = $1 OR u.branch_id IS NULL)
       AND (
         EXISTS (
           SELECT 1 FROM user_roles ur
           JOIN role_permissions rp ON rp.role_id = ur.role_id
           JOIN permissions p ON p.id = rp.permission_id
           WHERE ur.user_id = u.id AND p.code IN ('system.admin', 'accounting.reconcile', 'accounting.view', 'online.finance', 'cash.view')
         )
         OR EXISTS (
           SELECT 1 FROM user_permission_grants g
           JOIN permissions p ON p.id = g.permission_id
           WHERE g.user_id = u.id AND g.revoked_at IS NULL AND g.starts_at <= now() AND g.expires_at > now()
             AND p.code IN ('system.admin', 'accounting.reconcile', 'accounting.view', 'online.finance', 'cash.view')
         )
       )
     ORDER BY (u.branch_id IS NULL) DESC, u.created_at ASC
     LIMIT 25`,
    [branchId, `مبلغ ${transferAmount.toFixed(2)} ج.م — المرجع: ${transfer.reference_number || 'بدون مرجع'}${notes ? ` (${notes})` : ''}`, transfer.id],
  );
}

export async function manualVerifyWalletTransfer(value: unknown, actor: Actor): Promise<WalletTransferRow> {
  assertWalletPermission(actor, walletVerifyPermissions);
  const input = parseWalletAction(value);
  const result = await transaction(async client => {
    const preview = await repository.walletTransfer(client, input.transferId);
    assertTransferAccess(actor, preview);
    if (preview.reference_number) await repository.lockWalletResource(client, `reference:${preview.merchant_phone}:${preview.provider}:${preview.reference_number.toUpperCase()}`);
    await lockPayableTarget(client, transferInput(preview), actor, input.action === 'REJECT');
    const existing = await repository.walletTransfer(client, input.transferId, true);
    assertTransferAccess(actor, existing);
    const status = nextWalletStatus(existing.status, input.action);
    if (status === existing.status) return existing;
    await repository.setWalletStatus(client, input.transferId, status, actor.id, input.notes);
    if (status === 'REJECTED') await reconcileRejectedTransfer(client, existing, actor, input.notes);
    await repository.walletAudit(client, actor.id, input.transferId, 'WALLET_TRANSFER_VERIFIED', status);
    const updated = await repository.walletTransfer(client, input.transferId);
    if (!updated) throw new Error('Wallet transfer could not be read after verification.');
    return updated;
  });
  publishWalletTransfer(result);
  return result;
}

export async function expireStaleWalletTransfers(actor: Actor, maxAgeHours = 24): Promise<{ expiredCount: number; ids: string[] }> {
  assertWalletPermission(actor, walletVerifyPermissions);
  const hours = Math.min(720, Math.max(1, Math.floor(Number(maxAgeHours) || 24)));
  const expired = await transaction(async client => {
    const rows = (await client.query<{ id: string }>(
      `UPDATE wallet_transfers wt
       SET status = 'EXPIRED',
           updated_at = now(),
           notes = TRIM(BOTH FROM CONCAT(COALESCE(wt.notes, ''), ' [EXPIRED]'))
       WHERE wt.status = 'PENDING'
         AND wt.created_at < now() - make_interval(hours => $1)
         AND (
           $2::uuid IS NULL OR EXISTS (
             SELECT 1 FROM sales s WHERE s.id = wt.sale_id AND s.branch_id = $2
           ) OR EXISTS (
             SELECT 1 FROM online_orders o WHERE o.id = wt.online_order_id AND o.branch_id = $2
           )
         )
       RETURNING wt.id`,
      [hours, actor.branchId ?? null],
    )).rows;
    const transfers: WalletTransferRow[] = [];
    for (const row of rows) {
      const full = await repository.walletTransfer(client, row.id);
      if (full) {
        if (full.sale_id) await reconcileRejectedTransfer(client, full, actor, 'EXPIRED');
        transfers.push(full);
      }
      await repository.walletAudit(client, actor.id, row.id, 'WALLET_TRANSFER_EXPIRED', 'EXPIRED');
    }
    return transfers;
  });
  for (const transfer of expired) publishWalletTransfer(transfer);
  return { expiredCount: expired.length, ids: expired.map(row => row.id) };
}

export async function listWalletTransfers(actor: Actor, params: URLSearchParams) {
  assertWalletPermission(actor, walletReadPermissions);
  const { limit, offset } = parseWalletPage(params);
  const rows = await repository.selectWalletTransfers(actor.branchId, limit + 1, offset);
  return {
    transfers: rows.slice(0, limit),
    nextOffset: rows.length > limit ? offset + limit : null,
    merchantPhone: primaryMerchantPhone(),
  };
}
