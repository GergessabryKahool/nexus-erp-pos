import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import type { PoolClient } from 'pg';
import { transaction, query } from '@/lib/server/db';
import { enqueueCustomerMessage, normalizeCustomerPhone } from '@/lib/server/customer-messages';
import { customerPhoneHash } from '@/lib/server/customer-messages';
import { requiredString, requiredUuid } from '@/lib/server/http';
import { signingSecret } from '@/lib/security/signing-secret';
import { trustedClientAddress } from '@/lib/security/trusted-client-address';
import { consumeRequestQuota } from '@/lib/server/request-rate-limit';

const tokenHash = (value: string) => createHash('sha256').update(value).digest('hex');
const reservationTokenKey = () => createHash('sha256').update(`reservation-token:${signingSecret()}`).digest();

function encryptReservationToken(token: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', reservationTokenKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()]);
  return `${iv.toString('base64url')}.${cipher.getAuthTag().toString('base64url')}.${ciphertext.toString('base64url')}`;
}

function decryptReservationToken(value: string) {
  const [iv, authTag, ciphertext] = value.split('.');
  if (!iv || !authTag || !ciphertext) throw new Error('Reservation token ciphertext is invalid.');
  const decipher = createDecipheriv('aes-256-gcm', reservationTokenKey(), Buffer.from(iv, 'base64url'));
  decipher.setAuthTag(Buffer.from(authTag, 'base64url'));
  return Buffer.concat([decipher.update(Buffer.from(ciphertext, 'base64url')), decipher.final()]).toString('utf8');
}

function publicUrl(path: string) {
  const base = process.env.APP_BASE_URL || (process.env.NODE_ENV === 'production' ? '' : 'http://localhost:3000');
  if (!base) return null;
  const url = new URL(base);
  if (process.env.NODE_ENV === 'production' && url.protocol !== 'https:') throw new Error('CONFIG:APP_BASE_URL must use HTTPS in production.');
  return new URL(path, url).toString();
}

export function newTrackingLink(token: string) {
  return publicUrl(`/track/${token}`) || `/track/${token}`;
}

export async function createOrderTracking(client: PoolClient, orderId: string, orderNumber: string, phone: string) {
  const token = randomBytes(32).toString('base64url');
  await client.query(
    `INSERT INTO online_order_tracking(order_id,token_hash,expires_at) VALUES($1,$2,now()+interval '180 days')
     ON CONFLICT(order_id) DO UPDATE SET token_hash=EXCLUDED.token_hash,expires_at=EXCLUDED.expires_at,
       revoked_at=NULL,created_at=now()`,
    [orderId, tokenHash(token)]
  );
  const link = newTrackingLink(token);
  await enqueueCustomerMessage(client, phone, `استلمنا طلبك ${orderNumber}. يمكنك متابعة حالته من هنا: ${link}`, 'online-order-created', orderId);
  return link;
}

/** Called under the order row lock, inside the same save transaction. */
export async function reconcileOrderTracking(
  client: PoolClient,
  orderId: string,
  orderNumber: string,
  phone: string,
  notificationsOptIn: boolean,
  previous?: { phone: string; notificationsOptIn: boolean }
) {
  if (notificationsOptIn) normalizeCustomerPhone(phone);
  const phoneChanged = Boolean(previous && previous.phone.replace(/\D/g, '') !== phone.replace(/\D/g, ''));
  const active = (await client.query(
    'SELECT 1 FROM online_order_tracking WHERE order_id=$1 AND revoked_at IS NULL AND expires_at>now()',
    [orderId]
  )).rowCount;
  const needsLink = notificationsOptIn && (!previous || !previous.notificationsOptIn || phoneChanged || !active);
  if (previous && (!notificationsOptIn || phoneChanged || needsLink)) {
    await client.query('UPDATE online_order_tracking SET revoked_at=now() WHERE order_id=$1 AND revoked_at IS NULL', [orderId]);
    // Remove only unsent notices for the old consent/contact. Preserve sent
    // history and already-claimed deliveries, whose obsolete links are revoked.
    await client.query(
      `DELETE FROM customer_message_outbox
       WHERE source_id=$1 AND source_type IN ('online-order-created','online-order-status')
         AND status IN ('PENDING','FAILED')`,
      [orderId]
    );
  }
  return needsLink ? createOrderTracking(client, orderId, orderNumber, phone) : null;
}

export async function notifyOrderStatus(client: PoolClient, order: Record<string, unknown>, status: string) {
  const tracking = (await client.query(
    'SELECT 1 FROM online_order_tracking WHERE order_id=$1 AND revoked_at IS NULL AND expires_at>now()',
    [order.id]
  )).rows[0];
  if (!tracking) return;
  const label: Record<string, string> = {
    CONFIRMED: 'تم تأكيد طلبك', PREPARED: 'طلبك جاهز', ASSIGNED: 'تم إسناد الطلب للمندوب',
    OUT_FOR_DELIVERY: 'طلبك خرج للتوصيل', DELIVERED: 'تم تسليم طلبك',
    RETURN_PENDING: 'تم تسجيل طلب إرجاع', RETURNED: 'تم إنهاء طلب الإرجاع',
    CANCELLED: 'تم إلغاء الطلب'
  };
  const message = `${label[status] || `تحدّثت حالة الطلب إلى ${status}`} (${String(order.order_number)}). استخدم رابط المتابعة الذي وصلك عند تسجيل الطلب.`;
  await enqueueCustomerMessage(client, String(order.customer_phone), message, 'online-order-status', String(order.id));
}

export async function publicOrderTracking(rawToken: string) {
  if (!/^[\w-]{40,60}$/.test(rawToken)) throw new Error('VALIDATION:رابط متابعة الطلب غير صالح أو انتهت صلاحيته.');
  const order = (await query(
    `SELECT o.order_number,o.status,o.delivery_mode,o.created_at,o.updated_at,o.total,
            b.name AS branch_name,t.expires_at
     FROM online_order_tracking t JOIN online_orders o ON o.id=t.order_id
     JOIN branches b ON b.id=o.branch_id
     WHERE t.token_hash=$1 AND t.revoked_at IS NULL AND t.expires_at>now()`,
    [tokenHash(rawToken)]
  )).rows[0];
  if (!order) throw new Error('VALIDATION:رابط متابعة الطلب غير صالح أو انتهت صلاحيته.');
  const events = (await query(
    `SELECT to_status,created_at FROM online_order_events
     WHERE order_id=(SELECT order_id FROM online_order_tracking WHERE token_hash=$1)
       AND to_status IS NOT NULL ORDER BY created_at`,
    [tokenHash(rawToken)]
  )).rows;
  return {
    orderNumber: order.order_number,
    status: order.status,
    deliveryMode: order.delivery_mode,
    createdAt: order.created_at,
    updatedAt: order.updated_at,
    branchName: order.branch_name,
    events
  };
}

export async function publicReservationBranches() {
  return (await query(
    `SELECT b.id,b.name,b.address,b.phone
     FROM branches b WHERE b.active AND EXISTS(
       SELECT 1 FROM restaurant_tables t WHERE t.branch_id=b.id AND t.status<>'OUT_OF_SERVICE'
     ) ORDER BY b.name`
  )).rows;
}

export async function createPublicReservation(raw: unknown, request: Request) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('VALIDATION:بيانات الحجز غير صحيحة.');
  const body = raw as Record<string, unknown>;
  const branchId = requiredUuid(body.branchId, 'الفرع');
  const name = requiredString(body.name, 'الاسم');
  if (name.length > 160) throw new Error('VALIDATION:الاسم يتجاوز الحد المسموح.');
  const phone = normalizeCustomerPhone(body.phone);
  const partySize = Number(body.partySize);
  if (!Number.isInteger(partySize) || partySize < 1 || partySize > 20) throw new Error('VALIDATION:عدد الأشخاص يجب أن يكون بين 1 و20.');
  const requestKey = requiredUuid(body.requestKey, 'مفتاح الطلب');
  const ip = trustedClientAddress(request.headers.get('x-forwarded-for'), process.env.TRUSTED_PROXY_HOPS);
  const ipHash = ip ? customerPhoneHash(ip) : null;
  if (!ip) {
    const fallbackQuota = await consumeRequestQuota('public.reservation.unresolved', 'unresolved', 30, 60 * 60_000);
    if (!fallbackQuota.allowed) throw new Error('VALIDATION:تم الوصول إلى حد طلبات الحجز. حاول مرة أخرى بعد ساعة.');
  }
  if (typeof body.startsAt !== 'string' || body.startsAt.length > 40) throw new Error('VALIDATION:موعد الحجز غير صحيح.');
  const startsAt = new Date(body.startsAt);
  const now = Date.now();
  if (!Number.isFinite(startsAt.getTime()) || startsAt.getTime() < now + 60 * 60_000 || startsAt.getTime() > now + 60 * 24 * 60 * 60_000) {
    throw new Error('VALIDATION:اختر موعدًا بعد ساعة وخلال الستين يومًا القادمة.');
  }
  const endsAt = new Date(startsAt.getTime() + 2 * 60 * 60_000);
  const result = await transaction(async client => {
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [`public-reservation-request:${requestKey}`]);
    const existing = (await client.query(
      `SELECT id,branch_id,guest_name,guest_phone,party_size,reserved_at,public_request_ip_hash,public_token_ciphertext
       FROM reservations WHERE public_request_key=$1 FOR UPDATE`,
      [requestKey]
    )).rows[0];
    if (existing) {
      const sameRequest = existing.branch_id === branchId
        && existing.guest_name === name
        && existing.guest_phone === `+${phone}`
        && Number(existing.party_size) === partySize
        && new Date(existing.reserved_at).getTime() === startsAt.getTime()
        && existing.public_request_ip_hash === ipHash;
      if (!sameRequest) throw new Error('VALIDATION:مفتاح الطلب مستخدم بالفعل لطلب حجز آخر.');
      let token = existing.public_token_ciphertext ? decryptReservationToken(existing.public_token_ciphertext) : '';
      if (!token) {
        token = randomBytes(32).toString('base64url');
        await client.query(
          'UPDATE reservations SET public_token_hash=$2,public_token_ciphertext=$3 WHERE id=$1',
          [existing.id, tokenHash(token), encryptReservationToken(token)]
        );
      }
      return { id: existing.id as string, token };
    }
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [`public-reservation-phone:${phone}`]);
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [`public-reservation:${branchId}`]);
    const rate = (await client.query(
      `SELECT
         (SELECT count(*)::int FROM reservations WHERE guest_phone=$2 AND created_at>now()-interval '1 hour') AS phone_count,
         (SELECT count(*)::int FROM reservations WHERE $1::text IS NOT NULL AND public_request_ip_hash=$1 AND created_at>now()-interval '1 hour') AS ip_count`,
      [ipHash, `+${phone}`]
    )).rows[0];
    if (rate.phone_count >= 5 || rate.ip_count >= 5) throw new Error('VALIDATION:تم الوصول إلى حد طلبات الحجز. حاول مرة أخرى بعد ساعة.');
    const branch = (await client.query('SELECT id FROM branches WHERE id=$1 AND active', [branchId])).rows[0];
    if (!branch) throw new Error('VALIDATION:اختر فرعًا متاحًا.');
    const candidates = (await client.query(
      `SELECT t.id FROM restaurant_tables t
       WHERE t.branch_id=$1 AND t.seats >= $2 AND t.status<>'OUT_OF_SERVICE'
         AND NOT EXISTS(
           SELECT 1 FROM reservations r
           WHERE r.table_id=t.id AND r.status IN ('PENDING','CONFIRMED','SEATED')
             AND r.reserved_at < $4 AND r.ends_at > $3
         )
       ORDER BY t.seats,t.id FOR UPDATE OF t SKIP LOCKED`,
      [branchId, partySize, startsAt.toISOString(), endsAt.toISOString()]
    )).rows;
    const table = candidates[0];
    if (!table) throw new Error('VALIDATION:لا توجد طاولة متاحة لهذا الموعد؛ جرّب وقتًا آخر.');
    const customer = (await client.query(
      'SELECT id FROM customers WHERE phone_normalized=$1 AND active ORDER BY created_at LIMIT 1',
      [phone]
    )).rows[0];
    const token = randomBytes(32).toString('base64url');
    const reservation = (await client.query(
      `INSERT INTO reservations(branch_id,table_id,customer_id,guest_name,guest_phone,party_size,reserved_at,ends_at,status,public_token_hash,public_token_ciphertext,public_request_key,public_request_ip_hash)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,'PENDING',$9,$10,$11,$12) RETURNING id`,
      [branchId, table.id, customer?.id || null, name, `+${phone}`, partySize, startsAt.toISOString(), endsAt.toISOString(), tokenHash(token), encryptReservationToken(token), requestKey, ipHash]
    )).rows[0];
    const link = publicUrl(`/reservation/${token}`);
    if (link) await enqueueCustomerMessage(client, phone, `تم استلام طلب حجزك في ${startsAt.toLocaleString('ar-EG')}. الحجز بانتظار تأكيد الفرع. متابعة الحالة: ${link}`, 'reservation-request', reservation.id);
    return { id: reservation.id as string, token };
  });
  return { token: result.token, reservationId: result.id, link: publicUrl(`/reservation/${result.token}`) };
}

export async function publicReservationStatus(rawToken: string) {
  if (!/^[\w-]{40,60}$/.test(rawToken)) throw new Error('VALIDATION:رابط الحجز غير صالح.');
  const row = (await query(
    `SELECT r.guest_name,r.party_size,r.reserved_at,r.ends_at,r.status,b.name AS branch_name,b.phone AS branch_phone
     FROM reservations r JOIN branches b ON b.id=r.branch_id
     WHERE r.public_token_hash=$1`,
    [tokenHash(rawToken)]
  )).rows[0];
  if (!row) throw new Error('VALIDATION:رابط الحجز غير صالح.');
  return row;
}

export async function cancelPublicReservation(rawToken: string) {
  if (!/^[\w-]{40,60}$/.test(rawToken)) throw new Error('VALIDATION:رابط الحجز غير صالح.');
  return transaction(async client => {
    const row = (await client.query(
      'SELECT id,status FROM reservations WHERE public_token_hash=$1 FOR UPDATE',
      [tokenHash(rawToken)]
    )).rows[0];
    if (!row) throw new Error('VALIDATION:رابط الحجز غير صالح.');
    if (!['PENDING', 'CONFIRMED'].includes(row.status)) throw new Error('VALIDATION:لا يمكن إلغاء الحجز في حالته الحالية.');
    await client.query("UPDATE reservations SET status='CANCELLED' WHERE id=$1", [row.id]);
    return { status: 'CANCELLED' };
  });
}
