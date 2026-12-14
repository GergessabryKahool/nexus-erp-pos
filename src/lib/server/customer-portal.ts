import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { giftCodeHash } from '@/lib/domain/crm';
import { customerPhoneHash, flushCustomerMessages, normalizeCustomerPhone } from '@/lib/server/customer-messages';
import { query, transaction } from '@/lib/server/db';
import { signingSecret } from '@/lib/security/signing-secret';
import { trustedClientAddress } from '@/lib/security/trusted-client-address';
import { consumeRequestQuota } from '@/lib/server/request-rate-limit';

const CUSTOMER_COOKIE = 'gerges_customer';
const CUSTOMER_SESSION_SECONDS = 60 * 60 * 24 * 30;
const OTP_LIFETIME_MINUTES = 10;

const digest = (value: string) => createHash('sha256').update(value).digest('hex');
const otpHash = (phone: string, code: string) => createHmac('sha256', signingSecret()).update(`customer-otp:${phone}:${code}`).digest('hex');
const sessionHash = (token: string) => digest(`customer-session:${token}`);

export { CUSTOMER_COOKIE, CUSTOMER_SESSION_SECONDS, customerPhoneHash, normalizeCustomerPhone };

export function cookieToken(request: Request) {
  const cookie = request.headers.get('cookie') || '';
  return cookie.split(';').map(value => value.trim()).find(value => value.startsWith(`${CUSTOMER_COOKIE}=`))?.slice(CUSTOMER_COOKIE.length + 1) || '';
}

export async function customerIdentity(request: Request) {
  const token = cookieToken(request);
  if (!/^[\w-]{40,60}$/.test(token)) return null;
  return (await query(
    `SELECT i.id,i.phone_normalized
     FROM customer_sessions s JOIN customer_identities i ON i.id=s.identity_id
     WHERE s.token_hash=$1 AND s.revoked_at IS NULL AND s.expires_at>now()`,
    [sessionHash(token)]
  )).rows[0] as { id: string; phone_normalized: string } | undefined || null;
}

export async function requestCustomerOtp(rawPhone: unknown, request: Request) {
  const phone = normalizeCustomerPhone(rawPhone);
  const ip = trustedClientAddress(request.headers.get('x-forwarded-for'), process.env.TRUSTED_PROXY_HOPS);
  const ipHash = customerPhoneHash(ip || 'unavailable');
  if (!ip) {
    const fallbackQuota = await consumeRequestQuota('customer.otp.unresolved', 'unresolved', 60, 60 * 60_000);
    if (!fallbackQuota.allowed) return { accepted: true };
  }
  const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
  const id = await transaction(async client => {
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [`customer-otp:${phone}`]);
    if (ip) await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [`customer-otp-ip:${ipHash}`]);
    const eligible = (await client.query(
      `SELECT EXISTS(SELECT 1 FROM customers WHERE phone_normalized=$1 AND active)
         OR EXISTS(SELECT 1 FROM online_orders WHERE customer_phone_normalized=$1) AS eligible`,
      [phone]
    )).rows[0].eligible as boolean;
    if (!eligible) return null;
    const limits = (await client.query(
      `SELECT
         (SELECT count(*)::int FROM customer_otp_codes WHERE phone_normalized=$1 AND created_at>now()-interval '15 minutes') AS phone_count,
         (SELECT CASE WHEN $2::text IS NULL THEN 0 ELSE count(*)::int END FROM customer_otp_codes WHERE request_ip_hash=$2 AND created_at>now()-interval '1 hour') AS ip_count,
         (SELECT max(created_at) FROM customer_otp_codes WHERE phone_normalized=$1) AS last_requested`,
      [phone, ip ? ipHash : null]
    )).rows[0];
    if (limits.phone_count >= 3 || limits.ip_count >= 10
      || (limits.last_requested && Date.now() - new Date(limits.last_requested).getTime() < 60_000)) return null;
    await client.query('UPDATE customer_otp_codes SET used_at=now() WHERE phone_normalized=$1 AND used_at IS NULL', [phone]);
    const otpId = (await client.query(
      `INSERT INTO customer_otp_codes(phone_normalized,code_hash,request_ip_hash,expires_at)
       VALUES($1,$2,$3,now()+interval '${OTP_LIFETIME_MINUTES} minutes') RETURNING id`,
      [phone, otpHash(phone, code), ipHash]
    )).rows[0].id as string;
    const message = await client.query(
      `INSERT INTO customer_message_outbox(phone_normalized,message,source_type,source_id)
       VALUES($1,$2,'customer-otp',$3) RETURNING id`,
      [phone, `رمز دخول حسابك هو ${code}. صالح لمدة 10 دقائق ولا تشاركه مع أحد.`, otpId]
    );
    return message.rows[0].id as string;
  });
  if (id) await flushCustomerMessages(1, id);
  return { accepted: true };
}

export async function verifyCustomerOtp(rawPhone: unknown, rawCode: unknown) {
  const phone = normalizeCustomerPhone(rawPhone);
  if (typeof rawCode !== 'string' || !/^\d{6}$/.test(rawCode)) throw new Error('VALIDATION:أدخل رمز التحقق المكوّن من 6 أرقام.');
  const result = await transaction(async client => {
    const row = (await client.query(
      `SELECT * FROM customer_otp_codes
       WHERE phone_normalized=$1 AND used_at IS NULL AND expires_at>now() AND attempt_count<5
       ORDER BY created_at DESC LIMIT 1 FOR UPDATE`,
      [phone]
    )).rows[0];
    if (!row) throw new Error('VALIDATION:الرمز غير صالح أو انتهت صلاحيته؛ اطلب رمزًا جديدًا.');
    const expected = Buffer.from(row.code_hash);
    const actual = Buffer.from(otpHash(phone, rawCode));
    if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
      const attempts = Number(row.attempt_count) + 1;
      await client.query('UPDATE customer_otp_codes SET attempt_count=$2,used_at=CASE WHEN $2>=5 THEN now() ELSE used_at END WHERE id=$1', [row.id, attempts]);
      return { error: 'رمز التحقق غير صحيح.' };
    }
    const eligible = (await client.query(
      `SELECT EXISTS(SELECT 1 FROM customers WHERE phone_normalized=$1 AND active)
         OR EXISTS(SELECT 1 FROM online_orders WHERE customer_phone_normalized=$1) AS eligible`,
      [phone]
    )).rows[0].eligible as boolean;
    if (!eligible) return { error: 'تعذر العثور على حساب مرتبط بهذا الرقم.' };
    await client.query('UPDATE customer_otp_codes SET used_at=now() WHERE id=$1', [row.id]);
    const identity = (await client.query(
      'INSERT INTO customer_identities(phone_normalized) VALUES($1) ON CONFLICT(phone_normalized) DO UPDATE SET verified_at=now() RETURNING id',
      [phone]
    )).rows[0];
    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + CUSTOMER_SESSION_SECONDS * 1000);
    await client.query('INSERT INTO customer_sessions(identity_id,token_hash,expires_at) VALUES($1,$2,$3)', [identity.id, sessionHash(token), expiresAt]);
    return { token, identityId: identity.id, expiresAt, error: null };
  });
  if ('error' in result && result.error) throw new Error(`VALIDATION:${result.error}`);
  return result;
}

export async function revokeCustomerSession(request: Request) {
  const token = cookieToken(request);
  if (!token) return;
  await query('UPDATE customer_sessions SET revoked_at=now() WHERE token_hash=$1 AND revoked_at IS NULL', [sessionHash(token)]);
}

export async function customerAccount(identityId: string) {
  const identity = (await query('SELECT phone_normalized FROM customer_identities WHERE id=$1', [identityId])).rows[0];
  if (!identity) throw new Error('VALIDATION:سجّل الدخول مرة أخرى.');
  const phone = identity.phone_normalized as string;
  const [orders, points, coupons, giftCards, reservations, eligibleReviews, reviews] = await Promise.all([
    query(
      `SELECT s.id,s.sale_number,s.completed_at,s.total,s.status,b.name AS branch_name,
              COALESCE(json_agg(json_build_object('name',si.product_name,'quantity',si.quantity,'unit',si.unit_name,'total',si.line_total))
                FILTER(WHERE si.id IS NOT NULL),'[]') AS items,
              EXISTS(SELECT 1 FROM customer_reviews r WHERE r.sale_id=s.id) AS reviewed
       FROM sales s JOIN customers c ON c.id=s.customer_id JOIN branches b ON b.id=s.branch_id
       LEFT JOIN sale_items si ON si.sale_id=s.id
       WHERE c.phone_normalized=$1 AND c.active AND s.status='COMPLETED'
       GROUP BY s.id,b.name ORDER BY s.completed_at DESC NULLS LAST LIMIT 50`,
      [phone]
    ),
    query(
      `SELECT a.balance,a.lifetime_earned,b.name AS branch_name,
              COALESCE(json_agg(json_build_object('points',m.points,'kind',m.kind,'createdAt',m.created_at)
                ORDER BY m.created_at DESC) FILTER(WHERE m.id IS NOT NULL),'[]') AS movements
       FROM loyalty_accounts a JOIN customers c ON c.id=a.customer_id JOIN branches b ON b.id=a.branch_id
       LEFT JOIN loyalty_movements m ON m.account_id=a.id
       WHERE c.phone_normalized=$1 AND c.active GROUP BY a.id,b.name`,
      [phone]
    ),
    query(
      `SELECT c.id,c.amount,c.points_spent,c.status,c.created_at,r.name AS reward_name,b.name AS branch_name
       FROM reward_coupons c JOIN customers u ON u.id=c.customer_id JOIN loyalty_rewards r ON r.id=c.reward_id
       JOIN branches b ON b.id=c.branch_id WHERE u.phone_normalized=$1 AND u.active ORDER BY c.created_at DESC LIMIT 50`,
      [phone]
    ),
    query(
      `SELECT g.id,g.masked_code,g.balance,g.expires_on,b.name AS branch_name
       FROM customer_gift_cards l JOIN gift_cards g ON g.id=l.gift_card_id JOIN branches b ON b.id=g.branch_id
       WHERE l.identity_id=$1 AND g.active ORDER BY l.linked_at DESC`,
      [identityId]
    ),
    query(
      `SELECT r.id,r.guest_name,r.party_size,r.reserved_at,r.ends_at,r.status,b.name AS branch_name
       FROM reservations r JOIN branches b ON b.id=r.branch_id
       WHERE regexp_replace(COALESCE(r.guest_phone,''),'[^0-9]','','g')=$1
       ORDER BY r.reserved_at DESC LIMIT 30`,
      [phone]
    ),
    query(
      `SELECT s.id,s.sale_number,s.completed_at,s.total,b.name AS branch_name
       FROM sales s JOIN customers c ON c.id=s.customer_id JOIN branches b ON b.id=s.branch_id
       LEFT JOIN customer_reviews r ON r.sale_id=s.id
       WHERE c.phone_normalized=$1 AND c.active AND s.status='COMPLETED'
         AND s.completed_at>now()-interval '180 days' AND r.id IS NULL
       ORDER BY s.completed_at DESC LIMIT 30`,
      [phone]
    ),
    query(
      `SELECT r.sale_id,r.rating,r.comment,r.status,r.created_at,s.sale_number
       FROM customer_reviews r JOIN customers c ON c.id=r.customer_id JOIN sales s ON s.id=r.sale_id
       WHERE c.phone_normalized=$1 AND c.active ORDER BY r.created_at DESC LIMIT 50`,
      [phone]
    )
  ]);
  return {
    phone: `+${phone}`,
    orders: orders.rows,
    points: points.rows.map(row => ({ ...row, movements: (row.movements as Array<{ createdAt: string }>).slice(0, 20) })),
    coupons: coupons.rows,
    giftCards: giftCards.rows,
    reservations: reservations.rows,
    eligibleReviews: eligibleReviews.rows,
    reviews: reviews.rows
  };
}

export async function linkCustomerGiftCard(identityId: string, rawCode: unknown) {
  if (typeof rawCode !== 'string' || rawCode.trim().length < 12 || rawCode.trim().length > 100) throw new Error('VALIDATION:أدخل كود بطاقة صحيحًا.');
  await transaction(async client => {
    const card = (await client.query(
      `SELECT id FROM gift_cards
       WHERE code_hash=$1 AND active AND (expires_on IS NULL OR expires_on >= (now() AT TIME ZONE 'Africa/Cairo')::date)`,
      [giftCodeHash(rawCode)]
    )).rows[0];
    if (!card) throw new Error('VALIDATION:البطاقة غير متاحة أو منتهية الصلاحية.');
    await client.query('INSERT INTO customer_gift_cards(identity_id,gift_card_id) VALUES($1,$2) ON CONFLICT DO NOTHING', [identityId, card.id]);
  });
}

export async function submitCustomerReview(identityId: string, saleId: unknown, rawRating: unknown, rawComment: unknown) {
  if (typeof saleId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(saleId)) throw new Error('VALIDATION:الفاتورة غير صحيحة.');
  const rating = Number(rawRating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw new Error('VALIDATION:اختر تقييمًا من نجمة إلى خمس نجوم.');
  if (typeof rawComment !== 'string' || rawComment.trim().length > 1200) throw new Error('VALIDATION:التعليق يتجاوز 1200 حرف.');
  return transaction(async client => {
    const identity = (await client.query('SELECT phone_normalized FROM customer_identities WHERE id=$1', [identityId])).rows[0];
    const sale = (await client.query(
      `SELECT s.id,s.customer_id,s.branch_id FROM sales s
       JOIN customers c ON c.id=s.customer_id
       WHERE s.id=$1 AND s.status='COMPLETED' AND s.completed_at>now()-interval '180 days'
         AND c.phone_normalized=$2 AND c.active FOR KEY SHARE OF s`,
      [saleId, identity?.phone_normalized]
    )).rows[0];
    if (!sale) throw new Error('VALIDATION:لا يمكن تقييم هذه الفاتورة.');
    const result = await client.query(
      `INSERT INTO customer_reviews(sale_id,customer_id,branch_id,rating,comment)
       VALUES($1,$2,$3,$4,$5) RETURNING id`,
      [sale.id, sale.customer_id, sale.branch_id, rating, rawComment.trim()]
    );
    return { id: result.rows[0].id, status: 'PENDING' };
  });
}
