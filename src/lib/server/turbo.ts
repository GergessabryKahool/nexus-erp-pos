import { query, transaction } from '@/lib/server/db';
import { assertActorBranch, type Actor } from '@/lib/server/auth';
import { onlineAccess } from '@/lib/domain/online';
import { requiredUuid } from '@/lib/server/http';
import { memoryCache } from '@/lib/server/memory-cache';
import { broadcastRealtimeEvent } from '@/lib/server/realtime-events';
import { inputObject } from '@/lib/domain/request-validation';
import { sealSecret, unsealSecret } from '@/lib/security/sealed-secret';

export const TURBO_STATUS_MAP: Record<string, { text: string; orderStatus?: string; badgeColor: string }> = {
  '1': { text: 'جديد / قيد الانتظار', orderStatus: 'ASSIGNED', badgeColor: '#3b82f6' },
  '2': { text: 'مقبول بشركة الشحن', orderStatus: 'ASSIGNED', badgeColor: '#6366f1' },
  '3': { text: 'قيد التوصيل مع الكابتن', orderStatus: 'OUT_FOR_DELIVERY', badgeColor: '#f59e0b' },
  '4': { text: 'تم التسليم والتحصيل بنجاح', orderStatus: 'DELIVERED', badgeColor: '#10b981' },
  '5': { text: 'مرتجع / رفض الاستلام', orderStatus: 'RETURN_PENDING', badgeColor: '#ef4444' },
  '6': { text: 'مؤجل من العميل', orderStatus: 'OUT_FOR_DELIVERY', badgeColor: '#eab308' },
  '7': { text: 'ملغي', orderStatus: 'CANCELLED', badgeColor: '#64748b' },
};

export type TurboConfig = {
  apiKey: string;
  clientCode: string;
  baseUrl: string;
};

export async function getTurboConfig(): Promise<TurboConfig> {
  const environmentKey=process.env.TURBO_API_KEY?.trim();
  const environmentClient=process.env.TURBO_CLIENT_CODE?.trim();
  if(environmentKey&&environmentClient)return {apiKey:environmentKey,clientCode:environmentClient,baseUrl:trustedTurboBase(process.env.TURBO_BASE_URL)};
  return memoryCache.getOrSet('turbo:config', async () => {
    let apiKey = process.env.TURBO_API_KEY?.trim() || '';
    let clientCode = process.env.TURBO_CLIENT_CODE?.trim() || '';
    let baseUrl = process.env.TURBO_BASE_URL?.trim() || 'https://platform.turbo.info/external-api/';

    const row = (await query<{ value: { apiKey?: string; clientCode?: string; baseUrl?: string } }>(
      "SELECT value FROM settings WHERE key='shipping_turbo' AND branch_id IS NULL LIMIT 1"
    )).rows[0];

    if (row?.value) {
      if (!apiKey && row.value.apiKey) apiKey = unsealSecret(row.value.apiKey.trim(), 'settings:shipping_turbo:apiKey');
      if (!clientCode && row.value.clientCode) clientCode = String(row.value.clientCode).trim();
      if (row.value.baseUrl) baseUrl = row.value.baseUrl.trim();
    }

    return { apiKey, clientCode, baseUrl:trustedTurboBase(baseUrl) };
  }, 60_000, 'shipping_turbo');
}

export function trustedTurboBase(value: string | undefined): string {
  const url=new URL(value?.trim()||'https://platform.turbo.info/external-api/');
  if(url.protocol!=='https:'||url.hostname!=='platform.turbo.info'||url.port||url.username||url.password||url.search||url.hash||!/^\/external-api\/?$/.test(url.pathname))throw new Error('VALIDATION:Untrusted carrier endpoint.');
  return 'https://platform.turbo.info/external-api/';
}

export function invalidateTurboConfig(): void {
  memoryCache.invalidateTag('shipping_turbo');
}

export async function saveTurboConfig(apiKey: string, clientCode: string, actorId: string | null) {
  const cleanKey = apiKey.trim();
  const cleanCode = clientCode.trim();
  if (!cleanCode || !/^\d+$/.test(cleanCode)) {
    throw new Error('VALIDATION:كود العميل يجب أن يتكون من أرقام فقط.');
  }

  await transaction(async client => {
    const sealedKey = cleanKey ? sealSecret(cleanKey, 'settings:shipping_turbo:apiKey') : '';
    await client.query(`
      INSERT INTO settings (branch_id, key, value, updated_by, updated_at)
      VALUES (NULL, 'shipping_turbo', $1::jsonb, $2, now())
      ON CONFLICT (branch_id, key) DO UPDATE
      SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()
    `, [JSON.stringify({ apiKey: sealedKey, clientCode: cleanCode }), actorId]);

    await client.query(`
      INSERT INTO audit_logs (user_id, action, entity_type, after_data)
      VALUES ($1, 'TURBO_SHIPPING_CONFIG_UPDATED', 'shipping', $2::jsonb)
    `, [actorId, JSON.stringify({ clientCode: cleanCode, keyConfigured: Boolean(cleanKey) })]);
  });

  invalidateTurboConfig();
  return getTurboConfig();
}

export function carrierCode(value: unknown): string {
  if (!['string', 'number'].includes(typeof value) || !/^\d{1,30}$/.test(String(value))) {
    throw new Error('VALIDATION:أدخل رقم بوليصة شحن Turbo صالحاً (أرقام فقط).');
  }
  return String(value);
}

export async function turbo(path: string, fields?: Record<string, unknown>, area = false) {
  if(!/^(search-order|add-order|canceled|get-government|get-area\/\d{1,5})$/.test(path))throw new Error('VALIDATION:Unknown carrier operation.');
  const config = await getTurboConfig();
  const key = config.apiKey;
  const client = config.clientCode;
  const base = config.baseUrl;

  if (path !== 'get-government' && (!key || !client)) {
    throw new Error('VALIDATION:بيانات الربط مع شركة الشحن غير مكتملة. يرجى إدخال مفتاح الربط وكود العميل أولاً.');
  }

  try {
    const url = base + path + (area ? '?authentication_key=' + encodeURIComponent(key) : '');
    const response = await fetch(url, {
      method: fields ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json' },
      body: fields ? JSON.stringify({ ...fields, authentication_key: key, main_client_code: client }) : undefined,
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(15000),
    });

    if (response.status === 404 && path === 'search-order') {
      throw new Error('VALIDATION:رقم الشحنة غير موجود في حساب Turbo المرتبط. تأكد من إدخال رقم البوليصة الصحيح.');
    }
    if (response.status === 401 || response.status === 403) {
      throw new Error('VALIDATION:شركة الشحن Turbo رفضت مفتاح الربط (Authentication Key). تأكد من صحة المفتاح وكود العميل.');
    }
    if (response.status === 429) {
      throw new Error('VALIDATION:شركة الشحن طلبت تقليل المحاولات (Rate Limit). انتظر دقيقة وأعد المحاولة.');
    }
    if (!response.ok) {
      throw new Error(`VALIDATION:استجابة غير متوقعة من شركة الشحن (كود ${response.status}).`);
    }

    const payload:unknown = await response.json();
    const json=Array.isArray(payload)?{data:payload}:inputObject(payload,'Carrier response');
    if (json.success === false) throw new Error('VALIDATION:Carrier rejected the request.');
    return json;
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('VALIDATION:')) throw error;
    throw new Error('VALIDATION:تعذر الاتصال بخادم شركة الشحن Turbo حاليًا. تأكد من اتصال الإنترنت وصحة الرابط.');
  }
}

export function parseTurboShipment(result: unknown, code: string) {
  const rawData = (result as { result?: unknown; data?: unknown })?.result || (result as { data?: unknown })?.data;
  const rows = Array.isArray(rawData) ? rawData : rawData ? [rawData] : [];
  if (!rows.length) throw new Error('VALIDATION:لم يتم العثور على بيانات لهذه الشحنة في Turbo.');

  const matches = rows.filter(row => row && String((row as { code?: unknown; order_number?: unknown }).code || (row as { order_number?: unknown }).order_number) === code);
  if(matches.length!==1)throw new Error('VALIDATION:Carrier must return exactly one matching shipment.');
  const row = inputObject(matches[0],'Shipment');

  const text = (value: unknown, max = 300) =>
    value == null ? '' : typeof value === 'string' || typeof value === 'number' ? String(value).slice(0, max) : '';

  const statusCode = text(row.status_code || row.status, 30);
  const rawStatusText = text(row.status_text || row.status);
  if(!rawStatusText||!/[\p{L}]/u.test(rawStatusText))throw new Error('VALIDATION:Carrier status must include its reported text.');
  const statusText = rawStatusText;

  const details: Record<string, string> = {
    return_reason: text(row.return_reason),
    delay_reason: text(row.delay_reason),
    returned_inventory_status: text(row.returned_inventory_status),
    branch: text(row.branch || row.branch_name),
    captain: text(row.captain || row.captain_name),
    captain_number1: text(row.captain_number1),
    captain_number2: text(row.captain_number2),
    mission_code: text(row.mission_code),
  };

  return { statusCode, statusText, details };
}

export async function lookupTurboShipment(code: string) {
  return parseTurboShipment(await turbo('search-order', { search_key: carrierCode(code) }), code);
}

async function persist(orderId: string, code: string, status: ReturnType<typeof parseTurboShipment>) {
  return transaction(async client => {
    const row = (await client.query('SELECT * FROM carrier_shipments WHERE order_id=$1 AND carrier_code=$2 FOR UPDATE', [orderId, code])).rows[0];
    if (!row) return;

    if (row.status_code !== status.statusCode || row.status_text !== status.statusText || Object.entries(status.details).some(([key, value]) => row.details[key] !== value)) {
      await client.query('INSERT INTO carrier_status_events(order_id,status_code,status_text,details) VALUES($1,$2,$3,$4)', [
        orderId, status.statusCode, status.statusText, JSON.stringify(status.details)
      ]);
    }

    await client.query(
      `UPDATE carrier_shipments
       SET status_changed_at=CASE WHEN status_code IS DISTINCT FROM $2 OR status_text IS DISTINCT FROM $3 THEN now() ELSE status_changed_at END,
           status_code=$2, status_text=$3, details=$4, synced_at=now(), last_error=NULL, next_sync_at=now()+interval '5 minutes'
       WHERE order_id=$1`,
      [orderId, status.statusCode, status.statusText, JSON.stringify(status.details)]
    );

    // Provider observations never bypass stock, collection or settlement workflows.
  });
}

export async function syncTurboOrder(orderId: string, force = false) {
  const row = (await query<{ carrier_code: string }>(
    `UPDATE carrier_shipments
     SET next_sync_at=now()+interval '30 seconds', last_attempt_at=now()
     WHERE order_id=$1
       AND carrier_code NOT LIKE 'PENDING:%'
       AND (last_attempt_at IS NULL OR last_attempt_at<now()-interval '15 seconds')
       AND ($2 OR next_sync_at<=now())
     RETURNING carrier_code`,
    [orderId, force]
  )).rows[0];

  if (!row) return { pending: true };
  try {
    await persist(orderId, row.carrier_code, await lookupTurboShipment(row.carrier_code));
    return { ok: true, carrierCode: row.carrier_code };
  } catch (cause) {
    await query("UPDATE carrier_shipments SET last_error='تعذر تحديث حالة الشحن؛ ستتم إعادة المحاولة', next_sync_at=now()+interval '60 seconds' WHERE order_id=$1", [orderId]);
    throw cause;
  }
}

const SHIPPABLE_ORDER_STATUSES = ['DRAFT', 'CONFIRMED', 'PREPARED', 'ASSIGNED', 'OUT_FOR_DELIVERY'];

export async function bindTurboShipment(actor: Actor, orderId: string, code: string) {
  onlineAccess(actor, 'online.dispatch');
  requiredUuid(orderId, 'Order');
  carrierCode(code);

  const order = (await query<{ branch_id: string; delivery_mode: string; status: string }>('SELECT branch_id, delivery_mode, status FROM online_orders WHERE id=$1', [orderId])).rows[0];
  if (!order || order.delivery_mode !== 'DELIVERY') throw new Error('VALIDATION:اختر طلباً صالحاً للتوصيل.');
  if (!SHIPPABLE_ORDER_STATUSES.includes(order.status)) throw new Error('VALIDATION:لا يمكن ربط شحنة بطلب منتهٍ أو ملغي.');
  assertActorBranch(actor, order.branch_id);

  const status = await lookupTurboShipment(code);
  const created = await transaction(async client => {
    const locked = (await client.query<{ branch_id: string; status: string }>('SELECT branch_id, status FROM online_orders WHERE id=$1 FOR UPDATE', [orderId])).rows[0];
    assertActorBranch(actor, locked.branch_id);
    if (!SHIPPABLE_ORDER_STATUSES.includes(locked.status)) throw new Error('VALIDATION:لا يمكن ربط شحنة بطلب منتهٍ أو ملغي.');
    const old = (await client.query<{ carrier_code: string; status_code: string | null }>('SELECT carrier_code, status_code FROM carrier_shipments WHERE order_id=$1', [orderId])).rows[0];
    if (old && old.status_code !== '7' && old.carrier_code !== code) {
      throw new Error('VALIDATION:هذا الطلب مرتبط بشحنة أخرى بالفعل. لا يمكن تعديل رقم الشحنة دون إلغائها أولاً.');
    }
    if (old && old.carrier_code === code && old.status_code !== '7') return false;
    if (old) {
      await client.query(
        "UPDATE carrier_shipments SET carrier_code=$2, created_by=$3, status_code=NULL, status_text=NULL, last_error=NULL, next_sync_at=now()+interval '30 seconds', last_attempt_at=now() WHERE order_id=$1",
        [orderId, code, actor.id]
      );
      return true;
    }
    await client.query("INSERT INTO carrier_shipments(order_id,carrier_code,created_by,next_sync_at,last_attempt_at) VALUES($1,$2,$3,now()+interval '30 seconds',now())", [orderId, code, actor.id]);
    return true;
  });

  if (created) await persist(orderId, code, status);
  return { ok: true, carrierCode: code };
}

/**
 * Creates a brand new shipment on Turbo automatically from an online order.
 */
export async function createTurboShipment(
  actor: Actor,
  orderId: string,
  options: {
    weight?: number;
    notes?: string;
    isFragile?: boolean;
    deliveryType?: number;
    government?: string;
    area?: string;
    address?: string;
    phone2?: string;
  } = {}
) {
  onlineAccess(actor, 'online.dispatch');
  requiredUuid(orderId, 'Order');

  const orderRes = await query<{
    id: string;
    branch_id: string;
    status: string;
    order_number: string;
    customer_name: string;
    customer_phone: string;
    address: string;
    total: number;
    delivery_mode: string;
    delivery_details: Record<string, unknown>;
    notes: string;
  }>(
    'SELECT id, branch_id, status, order_number, customer_name, customer_phone, address, total, delivery_mode, delivery_details, notes FROM online_orders WHERE id = $1',
    [orderId]
  );

  const order = orderRes.rows[0];
  if (!order || order.delivery_mode !== 'DELIVERY') {
    throw new Error('VALIDATION:اختر طلباً مخصصاً للتوصيل لإنشاء شحنة له.');
  }
  if (!SHIPPABLE_ORDER_STATUSES.includes(order.status)) {
    throw new Error('VALIDATION:لا يمكن إنشاء شحنة لطلب منتهٍ أو ملغي.');
  }
  assertActorBranch(actor, order.branch_id);

  // Validate delivery inputs and prepare payload BEFORE inserting the PENDING claim row.
  const [itemsRes, prepaidWalletRes] = await Promise.all([
    query<{ product_name: string; quantity: number; unit_name: string }>(
      'SELECT product_name, quantity, unit_name FROM online_order_items WHERE order_id = $1',
      [orderId]
    ),
    query<{ id: string; status: string }>(
      "SELECT id, status FROM wallet_transfers WHERE online_order_id = $1 AND status IN ('PENDING', 'CONFIRMED') ORDER BY created_at DESC LIMIT 1",
      [orderId]
    ),
  ]);
  const walletTransfer = prepaidWalletRes.rows[0];
  if (walletTransfer?.status === 'PENDING') {
    throw new Error('VALIDATION:لا يمكن إرسال شحنة لطلب مرتبط بتحويل محفظة قيد المراجعة. يجب تأكيد أو رفض التحويل من المالية أولاً.');
  }
  const orderSummary = itemsRes.rows.map(i => `${i.product_name} (${i.quantity} ${i.unit_name})`).join('، ') || 'طلب متجر';

  const details = { ...(order.delivery_details || {}) };
  if (options.government) details.government = options.government.trim();
  if (options.area) details.area = options.area.trim();
  if (options.phone2) details.phone2 = options.phone2.trim();

  const locationText = (value: unknown) => typeof value === 'string' ? value.trim() : '';
  const government = locationText(details.government || details.government_name || details.governmentName);
  const area = locationText(details.area || details.area_name || details.areaName);
  const phone2 = locationText(details.phone2);
  const address = (options.address || order.address || '').trim();

  if (!government) {
    throw new Error('VALIDATION:يجب تحديد المحافظة في تفاصيل التوصيل للطلب أولاً قبل إرساله لشركة الشحن.');
  }
  if (!area) {
    throw new Error('VALIDATION:يجب تحديد المنطقة أو الحي في تفاصيل التوصيل للطلب أولاً.');
  }
  if (!address) {
    throw new Error('VALIDATION:يجب إدخال عنوان التوصيل بالتفصيل.');
  }

  const codAmount = walletTransfer?.status === 'CONFIRMED' ? 0 : Math.round(Number(order.total) * 100) / 100;
  const payload = {
    government,
    area,
    address,
    amount_to_be_collected: codAmount,
    order_summary: orderSummary.slice(0, 500),
    weight: Math.max(0.5, Number(options.weight || 1)),
    notes: (options.notes || order.notes || '').slice(0, 500),
    delivery_type: options.deliveryType === 1 ? 1 : 0,
    remote_order_id: order.id,
    receiver: order.customer_name.trim(),
    phone1: order.customer_phone.trim(),
    phone2: phone2.trim(),
    is_fragile: options.isFragile ? 1 : 0,
    invoice_number: order.order_number,
  };

  const claimToken = `PENDING:${orderId}`;
  const existingOrClaimed = await transaction(async client => {
    const locked = (await client.query<{ status: string }>('SELECT status FROM online_orders WHERE id = $1 FOR UPDATE', [orderId])).rows[0];
    if (!locked || !SHIPPABLE_ORDER_STATUSES.includes(locked.status)) {
      throw new Error('VALIDATION:لا يمكن إنشاء شحنة لطلب منتهٍ أو ملغي.');
    }
    const old = (await client.query<{ carrier_code: string; status_code: string | null }>('SELECT carrier_code, status_code FROM carrier_shipments WHERE order_id = $1', [orderId])).rows[0];
    if (old && old.status_code !== '7') return old.carrier_code;
    if (old) {
      await client.query(
        `UPDATE carrier_shipments
         SET carrier_code = $2, created_by = $3, status_code = '0', status_text = 'جاري إنشاء البوليصة...', last_error = NULL, next_sync_at = now() + interval '5 minutes'
         WHERE order_id = $1`,
        [orderId, claimToken, actor.id]
      );
      return null;
    }
    await client.query(
      `INSERT INTO carrier_shipments(order_id, carrier_code, created_by, status_code, status_text, next_sync_at)
       VALUES($1, $2, $3, '0', 'جاري إنشاء البوليصة...', now() + interval '5 minutes')`,
      [orderId, claimToken, actor.id]
    );
    return null;
  });
  if (existingOrClaimed) {
    throw new Error(
      existingOrClaimed.startsWith('PENDING:')
        ? 'VALIDATION:يتم الآن إنشاء شحنة Turbo لهذا الطلب بالفعل. انتظر لحظة ثم حدّث الصفحة.'
        : `VALIDATION:هذا الطلب مرتبط بالفعل بشحنة في Turbo برقم: ${existingOrClaimed}`
    );
  }

  let code: string;
  try {
    const response = await turbo('add-order', payload);
    const nested = (value: unknown) => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
    const rawCode = response.order_number || response.code || nested(response.data).order_number || nested(response.data).code || nested(response.result).code || response.id;
    if (!rawCode) {
      throw new Error('VALIDATION:تعذر تأكيد إنشاء الشحنة؛ راجع حساب شركة الشحن قبل إعادة المحاولة.');
    }
    code = carrierCode(rawCode);
  } catch (cause) {
    await query("DELETE FROM carrier_shipments WHERE order_id = $1 AND carrier_code = $2 AND status_code = '0'", [orderId, claimToken]).catch(() => {});
    throw cause;
  }

  const initialDetails = {
    source: 'turbo_add_order',
    created_at: new Date().toISOString(),
    amount_to_be_collected: String(codAmount),
  };

  await transaction(async client => {
    await client.query(
      `INSERT INTO carrier_shipments(order_id, carrier_code, created_by, status_code, status_text, details, synced_at, next_sync_at)
       VALUES($1, $2, $3, '1', 'جديد / قيد الانتظار', $4, now(), now() + interval '5 minutes')
       ON CONFLICT (order_id) DO UPDATE
       SET carrier_code = EXCLUDED.carrier_code, status_code = '1', status_text = 'جديد / قيد الانتظار', details = EXCLUDED.details, synced_at = now()`,
      [orderId, code, actor.id, JSON.stringify(initialDetails)]
    );

    await client.query(
      `INSERT INTO carrier_status_events(order_id, status_code, status_text, details)
       VALUES($1, '1', 'تم إنشاء الشحنة في Turbo بنجاح', $2)`,
      [orderId, JSON.stringify({ carrier_code: code, auto_created: true })]
    );

    await client.query(
      `UPDATE online_orders
       SET delivery_details = $2, address = $3, updated_at = now()
       WHERE id = $1`,
      [orderId, JSON.stringify(details), address]
    );
  });

  return { ok: true, carrierCode: code };
}

/**
 * Cancels a shipment in Turbo
 */
export async function cancelTurboShipment(actor: Actor, orderId: string) {
  onlineAccess(actor, 'online.dispatch');
  requiredUuid(orderId, 'Order');
  const order=(await query<{branch_id:string}>('SELECT branch_id FROM online_orders WHERE id=$1',[orderId])).rows[0];
  if(!order)throw new Error('VALIDATION:Order was not found.');
  assertActorBranch(actor,order.branch_id);

  const shipment = (await query<{ carrier_code: string }>('SELECT carrier_code FROM carrier_shipments WHERE order_id = $1', [orderId])).rows[0];
  if (!shipment) throw new Error('VALIDATION:لا توجد شحنة مرتبطة بهذا الطلب.');

  await turbo('canceled', { id: shipment.carrier_code });
  await transaction(async client => {
    await client.query("UPDATE carrier_shipments SET status_code = '7', status_text = 'ملغي', synced_at = now() WHERE order_id = $1", [orderId]);
    await client.query("INSERT INTO carrier_status_events(order_id, status_code, status_text, details) VALUES($1, '7', 'تم إلغاء الشحنة في Turbo', '{}')", [orderId]);
  });

  return { ok: true };
}

/**
 * Fetch Egyptian governorates and areas from Turbo
 */
export async function turboLocations(government?: number) {
  if (government !== undefined && (!Number.isInteger(government) || government <= 0 || government > 10000)) {
    throw new Error('VALIDATION:رقم المحافظة غير صحيح.');
  }
  const kind = government ? 'area' : 'government';
  const parent = government || 0;

  const cached = (await query<{ id: number; name: string }>(
    "SELECT external_id AS id, name FROM carrier_locations WHERE kind=$1 AND parent_id=$2 AND updated_at>now()-interval '3 days' ORDER BY name",
    [kind, parent]
  )).rows;
  if (cached.length) return cached;

  const result = await turbo(government ? 'get-area/' + government : 'get-government', undefined, Boolean(government));
  const rawList = Array.isArray(result?.data) ? result.data : Array.isArray(result?.feed) ? result.feed : Array.isArray(result) ? result : [];
  if (!rawList.length && !result?.success) throw new Error('VALIDATION:تعذر استرجاع قائمة المناطق من شركة الشحن.');

  const rows = rawList.filter((row: Record<string, unknown>) => Number.isInteger(Number(row.id)) && typeof row.name === 'string' && row.name.length <= 200);

  await transaction(async client => {
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [`carrier-locations:${kind}:${parent}`]);
    await client.query('DELETE FROM carrier_locations WHERE kind=$1 AND parent_id=$2', [kind, parent]);
    for (const row of rows) {
      await client.query(
        'INSERT INTO carrier_locations(kind,parent_id,external_id,name) VALUES($1,$2,$3,$4) ON CONFLICT(kind,parent_id,external_id) DO UPDATE SET name=EXCLUDED.name,updated_at=now()',
        [kind, parent, Number(row.id), row.name]
      );
    }
  });

  return rows.map((row: { id: unknown; name: string }) => ({ id: Number(row.id), name: row.name }));
}

export async function syncDueTurboShipments() {
  const config = await getTurboConfig();
  if (!config.apiKey) return;
  const rows = (await query<{ order_id: string }>(
    `SELECT order_id FROM carrier_shipments
     WHERE next_sync_at <= now()
       AND carrier_code NOT LIKE 'PENDING:%'
       AND COALESCE(status_code, '') NOT IN ('4', '7')
     ORDER BY next_sync_at LIMIT 10`
  )).rows;
  for (const row of rows) {
    try {
      await syncTurboOrder(row.order_id);
    } catch {
      // Stored retry state; no secrets in logs.
    }
  }
}

/**
 * Safely processes and applies an incoming Turbo Webhook payload.
 * Matches an existing shipment, verifies current status from Turbo,
 * and updates carrier_shipments tracking status without bypassing stock or settlement workflows.
 */
export async function applyTurboWebhookPayload(payload: Record<string, unknown>) {
  const readIdentifier=(value:unknown,max:number)=>{
    if(value===undefined||value===null||value==='')return null;
    if(typeof value!=='string'&&typeof value!=='number')throw new Error('VALIDATION:Invalid callback identifier.');
    const text=String(value).trim();
    if(!text||text.length>max||/[\u0000-\u001f]/.test(text))throw new Error('VALIDATION:Invalid callback identifier.');
    return text;
  };
  const code=readIdentifier(payload.order_number,30);
  if(code)carrierCode(code);
  const remoteId=readIdentifier(payload.remote_order_id,120);
  if(!code&&!remoteId)throw new Error('VALIDATION:Callback shipment identifier is required.');
  // Callbacks may only refer to an already enrolled shipment. Their status text,
  // amount, phone numbers and claimed order identity are never authoritative.
  const rows=(await query<{order_id:string;carrier_code:string;branch_id:string}>(
    `SELECT s.order_id,s.carrier_code,o.branch_id FROM carrier_shipments s JOIN online_orders o ON o.id=s.order_id
     WHERE ($1::text IS NULL OR s.carrier_code=$1)
       AND ($2::text IS NULL OR o.id::text=$2 OR o.order_number=$2) LIMIT 2`,[code,remoteId])).rows;
  if(rows.length!==1)return {matched:false,orderId:null};
  const shipment=rows[0];
  const status=await lookupTurboShipment(shipment.carrier_code);
  await persist(shipment.order_id,shipment.carrier_code,status);
  broadcastRealtimeEvent('shipping:status_changed',{orderId:shipment.order_id,branchId:shipment.branch_id,statusCode:status.statusCode});
  return {matched:true,orderId:shipment.order_id,carrierCode:shipment.carrier_code};
}
