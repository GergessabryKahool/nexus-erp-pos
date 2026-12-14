import { createHash } from 'node:crypto';
import type { PoolClient } from 'pg';
import { transaction } from '@/lib/server/db';

export function normalizeCustomerPhone(value: unknown) {
  if (typeof value !== 'string' || value.length>40 || !/^\+?[\d ()-]+$/.test(value.trim())) throw new Error('VALIDATION:أدخل رقم الهاتف بصيغة دولية، مثل +201001234567.');
  const phone = value.replace(/\D/g, '');
  if (!/^[1-9]\d{7,14}$/.test(phone)) throw new Error('VALIDATION:أدخل رقم الهاتف بصيغة دولية، مثل +201001234567.');
  return phone;
}

export function customerPhoneHash(value: string) {
  return createHash('sha256').update(value).digest('hex');
}

export function customerMessageProviderConfigured() {
  const endpoint = process.env.CUSTOMER_MESSAGE_ENDPOINT;
  const token = process.env.CUSTOMER_MESSAGE_TOKEN;
  const channel = process.env.CUSTOMER_MESSAGE_CHANNEL;
  if (!endpoint || !token || !['sms', 'whatsapp'].includes(channel || '')) return false;
  try { return new URL(endpoint).protocol === 'https:'; } catch { return false; }
}

export async function deliverCustomerMessage(phone: string, message: string, idempotencyKey: string) {
  if (!customerMessageProviderConfigured()) throw new Error('CONFIG:Configure the customer SMS/WhatsApp provider before sending messages.');
  const response = await fetch(process.env.CUSTOMER_MESSAGE_ENDPOINT!, {
    method: 'POST',
    redirect: 'error',
    headers: {
      Authorization: `Bearer ${process.env.CUSTOMER_MESSAGE_TOKEN}`,
      'Content-Type': 'application/json',
      'Idempotency-Key': idempotencyKey
    },
    body: JSON.stringify({
      to: `+${normalizeCustomerPhone(phone)}`,
      channel: process.env.CUSTOMER_MESSAGE_CHANNEL,
      message: message.slice(0, 2000)
    }),
    signal: AbortSignal.timeout(10000)
  });
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    throw new Error(`CONFIG:Customer messaging provider returned HTTP ${response.status}.`);
  }
}

export async function enqueueCustomerMessage(client: PoolClient, phone: string, message: string, sourceType: string, sourceId?: string | null) {
  const normalized = normalizeCustomerPhone(phone);
  await client.query(
    'INSERT INTO customer_message_outbox(phone_normalized,message,source_type,source_id) VALUES($1,$2,$3,$4)',
    [normalized, message.slice(0, 2000), sourceType, sourceId || null]
  );
}

export async function flushCustomerMessages(limit = 20, onlyId?: string) {
  if (!customerMessageProviderConfigured()) return { sent: 0, failed: 0, pending: true };
  const messages = await transaction(async client => {
    await client.query(
      "UPDATE customer_message_outbox SET status='PENDING',locked_at=NULL WHERE status='SENDING' AND locked_at < now()-interval '2 minutes'"
    );
    return (await client.query(
      `WITH claimed AS (
        SELECT id FROM customer_message_outbox
        WHERE status IN ('PENDING','FAILED') AND attempts < 5 AND ($1::uuid IS NULL OR id=$1)
          AND (source_type<>'customer-otp' OR EXISTS(
            SELECT 1 FROM customer_otp_codes c WHERE c.id=customer_message_outbox.source_id
              AND c.used_at IS NULL AND c.expires_at>now()
          ))
        ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT $2
      )
      UPDATE customer_message_outbox m
      SET status='SENDING',attempts=m.attempts+1,locked_at=now(),last_error=NULL
      FROM claimed WHERE m.id=claimed.id
      RETURNING m.id,m.phone_normalized,m.message`,
      [onlyId || null, Math.max(1, Math.min(100, limit))]
    )).rows;
  });
  let sent = 0;
  let failed = 0;
  for (const message of messages) {
    try {
      await deliverCustomerMessage(message.phone_normalized, message.message, `customer-message-${message.id}`);
      await transaction(client => client.query(
        "UPDATE customer_message_outbox SET status='SENT',sent_at=now(),locked_at=NULL,last_error=NULL WHERE id=$1",
        [message.id]
      ).then(() => undefined));
      sent++;
    } catch (error) {
      const reason = error instanceof Error ? error.message.slice(0, 250) : 'Delivery failed.';
      await transaction(client => client.query(
        "UPDATE customer_message_outbox SET status='FAILED',locked_at=NULL,last_error=$2 WHERE id=$1",
        [message.id, reason]
      ).then(() => undefined));
      failed++;
    }
  }
  return { sent, failed, pending: false };
}
