import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';

// Every request and persistence check uses the integration runner's own migrated
// PostgreSQL fixture. Its provider credentials are disabled; no real messages.
export async function testOnlineOptInEdit({ request, check, database, main, other, warehouse }) {
  const product = (await database.query("SELECT id FROM products WHERE sku='TEST-ITEM-001'")).rows[0];
  const makeBody = (extra = {}) => ({ requestKey: randomUUID(), warehouseId: warehouse.id,
    customerName: 'Tracking edit fixture', customerPhone: '+201000000001', address: 'Fixture address',
    deliveryMode: 'DELIVERY', platform: 'OPTIN-EDIT-AUDIT', shippingTotal: 0,
    notificationsOptIn: false, items: [{ productId: product.id, quantity: 1 }], ...extra });
  const tracking = async id => (await database.query('SELECT token_hash,revoked_at,expires_at FROM online_order_tracking WHERE order_id=$1', [id])).rows[0];
  const messages = async id => (await database.query("SELECT phone_normalized,source_type,status,message FROM customer_message_outbox WHERE source_id=$1 AND source_type IN ('online-order-created','online-order-status') ORDER BY created_at,id", [id])).rows;
  const token = link => new URL(link, 'http://127.0.0.1').pathname.split('/').at(-1);
  const edit = async (order, body, extra = {}, expected = 200, session) => {
    const input = { ...body, ...extra, requestKey: randomUUID(), version: order.version };
    const result = (await request('/api/online/' + order.id, input, expected, 'PATCH', session)).data;
    if (expected === 200) Object.assign(order, result);
    return { input, result };
  };
  let body = makeBody(), order, firstEdit, firstLink, currentLink;
  await check('online draft with notifications disabled creates no tracking capability or message', async () => {
    order = (await request('/api/online', body, 201)).data;
    assert.equal(order.trackingLink, null);
    assert.equal(await tracking(order.id), undefined);
    assert.deepEqual(await messages(order.id), []);
  });
  await check('editing a draft to opt in creates a working public tracking link and one queued welcome', async () => {
    firstEdit = await edit(order, body, { notificationsOptIn: true });
    firstLink = currentLink = firstEdit.result.trackingLink;
    assert.equal(typeof firstLink, 'string');
    assert.ok(firstLink.includes('/track/'));
    const publicData = (await request('/api/public/orders/' + token(firstLink), undefined, 200, 'GET', '')).data;
    assert.equal(publicData.orderNumber, order.orderNumber);
    assert.equal(publicData.status, 'DRAFT');
    assert.ok(!('customer_phone' in publicData) && !('customerPhone' in publicData));
    const queue = await messages(order.id);
    assert.equal(queue.length, 1);
    assert.equal(queue[0].phone_normalized, '201000000001');
    assert.equal(queue[0].status, 'PENDING');
    assert.ok(queue[0].message.includes(firstLink));
  });
  await check('retrying the opt-in edit is idempotent and does not rotate or enqueue twice', async () => {
    const before = await tracking(order.id);
    assert.deepEqual((await request('/api/online/' + order.id, firstEdit.input, 200, 'PATCH')).data, firstEdit.result);
    assert.deepEqual(await tracking(order.id), before);
    assert.equal((await messages(order.id)).length, 1);
  });
  await check('cosmetic edits with the same normalized phone preserve the token and queued message', async () => {
    const before = await tracking(order.id);
    const edited = await edit(order, body, { notificationsOptIn: true, customerPhone: '+20 (100) 000-0001', notes: 'Same recipient' });
    assert.equal(edited.result.trackingLink, null);
    assert.deepEqual(await tracking(order.id), before);
    assert.equal((await messages(order.id)).length, 1);
  });
  await check('changing opted-in customer phone invalidates the previous link and replaces unsent notices', async () => {
    // Explicit fixture history, not a claim of provider delivery. Pending and
    // failed old-contact notices must disappear; a sent audit row must remain.
    await database.query(`INSERT INTO customer_message_outbox(phone_normalized,message,source_type,source_id,status,sent_at)
      VALUES('201000000001','Synthetic previously sent audit notice','online-order-status',$1,'SENT',now())`, [order.id]);
    await database.query(`INSERT INTO customer_message_outbox(phone_normalized,message,source_type,source_id,status,attempts)
      VALUES('201000000001','Synthetic failed old-contact notice','online-order-status',$1,'FAILED',1)`, [order.id]);
    const edited = await edit(order, body, { notificationsOptIn: true, customerPhone: '+201000000002' });
    currentLink = edited.result.trackingLink;
    assert.equal(typeof currentLink, 'string');
    assert.notEqual(currentLink, firstLink);
    await request('/api/public/orders/' + token(firstLink), undefined, 400, 'GET', '');
    await request('/api/public/orders/' + token(currentLink), undefined, 200, 'GET', '');
    const queue = await messages(order.id);
    assert.equal(queue.filter(row => row.phone_normalized === '201000000001' && ['PENDING','FAILED'].includes(row.status)).length, 0);
    assert.equal(queue.filter(row => row.phone_normalized === '201000000002' && row.status === 'PENDING').length, 1);
    const oldHistory = queue.filter(row => row.phone_normalized === '201000000001');
    assert.equal(oldHistory.length, 1);
    assert.equal(oldHistory[0].status, 'SENT');
    assert.equal(oldHistory[0].message, 'Synthetic previously sent audit notice');
  });
  await check('opting out revokes the public link and cancels queued order messages', async () => {
    await edit(order, body, { notificationsOptIn: false, customerPhone: '+201000000002' });
    assert.ok((await tracking(order.id)).revoked_at);
    await request('/api/public/orders/' + token(currentLink), undefined, 400, 'GET', '');
    assert.equal((await messages(order.id)).filter(row => ['PENDING','FAILED'].includes(row.status)).length, 0);
  });
  await check('opting back in renews the one tracking row without reactivating old links', async () => {
    const oldLink = currentLink;
    const edited = await edit(order, body, { notificationsOptIn: true, customerPhone: '+201000000002' });
    currentLink = edited.result.trackingLink;
    assert.equal(typeof currentLink, 'string');
    assert.notEqual(currentLink, oldLink);
    assert.equal((await tracking(order.id)).revoked_at, null);
    assert.equal(Number((await database.query('SELECT count(*) AS n FROM online_order_tracking WHERE order_id=$1',[order.id])).rows[0].n), 1);
    await request('/api/public/orders/' + token(oldLink), undefined, 400, 'GET', '');
    await request('/api/public/orders/' + token(currentLink), undefined, 200, 'GET', '');
  });
  await check('invalid notification phone rolls back draft edits, capability and outbox together', async () => {
    const storedBefore = (await database.query('SELECT customer_phone,version FROM online_orders WHERE id=$1',[order.id])).rows[0];
    const trackingBefore = await tracking(order.id), messagesBefore = await messages(order.id);
    await edit(order, body, { notificationsOptIn: true, customerPhone: '01000000003' }, 400);
    assert.deepEqual((await database.query('SELECT customer_phone,version FROM online_orders WHERE id=$1',[order.id])).rows[0],storedBefore);
    assert.deepEqual(await tracking(order.id),trackingBefore);
    assert.deepEqual(await messages(order.id),messagesBefore);
  });
  await check('foreign-branch edit is rejected without changing the tracking owner or message queue', async () => {
    const password = randomBytes(24).toString('hex');
    await request('/api/users',{username:'tracking_other_branch',displayName:'Tracking other branch',password,branchId:other.id,permissions:['online.view','online.create']},201);
    const login = await request('/api/auth/login',{username:'tracking_other_branch',password});
    const cookie = login.response.headers.get('set-cookie').split(';')[0];
    const trackingBefore = await tracking(order.id), messagesBefore = await messages(order.id);
    await edit(order, body, { notificationsOptIn: true, customerPhone: '+201000000003' }, 403, cookie);
    assert.deepEqual(await tracking(order.id),trackingBefore);
    assert.deepEqual(await messages(order.id),messagesBefore);
  });
  await check('replaying a prior contact edit cannot reactivate its obsolete bearer token', async () => {
    const trackingBefore = await tracking(order.id), messagesBefore = await messages(order.id);
    assert.deepEqual((await request('/api/online/' + order.id, firstEdit.input, 200, 'PATCH')).data, firstEdit.result);
    assert.deepEqual(await tracking(order.id),trackingBefore);
    assert.deepEqual(await messages(order.id),messagesBefore);
    await request('/api/public/orders/' + token(firstLink), undefined, 400, 'GET', '');
    await request('/api/public/orders/' + token(currentLink), undefined, 200, 'GET', '');
  });
  await check('later order statuses queue notifications only for the current opted-in recipient', async () => {
    const confirmed=(await request('/api/online/'+order.id,{requestKey:randomUUID(),version:order.version,action:'confirm'})).data;
    Object.assign(order,confirmed);
    const statusMessages=(await messages(order.id)).filter(row=>row.source_type==='online-order-status'&&row.status==='PENDING');
    assert.equal(statusMessages.length,1);assert.equal(statusMessages[0].phone_normalized,'201000000002');
    const cancelled=(await request('/api/online/'+order.id,{requestKey:randomUUID(),version:order.version,action:'cancel',notes:'Fixture cancellation'})).data;
    Object.assign(order,cancelled);
    assert.equal(order.status,'CANCELLED');
    const balance=(await database.query('SELECT reserved_quantity FROM inventory_balances WHERE warehouse_id=$1 AND product_id=$2 AND location_id IS NULL AND variant_id IS NULL',[warehouse.id,product.id])).rows[0];
    assert.equal(Number(balance.reserved_quantity),0);
  });
  if (process.argv.includes('--tracking-browser')) await check('public order tracking browser renders saved status, refreshes, and rejects an obsolete capability', async () => {
    const { chromium, expect } = await import('@playwright/test');
    const base = `http://127.0.0.1:${process.env.INTEGRATION_TEST_PORT || '4317'}`;
    const browser = await chromium.launch({ channel: 'chrome', headless: true });
    const errors = [];
    try {
      const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'ar-EG', timezoneId: 'Africa/Cairo' });
      await context.route('**/*', route => {
        const url = new URL(route.request().url());
        return url.origin === base || ['data:', 'blob:', 'about:'].includes(url.protocol) ? route.continue() : route.abort();
      });
      const page = await context.newPage();
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(new URL(currentLink, base).href);
      await expect(page.getByRole('heading', { name: 'حالة طلبك', exact: true })).toBeVisible();
      await expect(page.getByRole('heading', { name: order.orderNumber, exact: true })).toBeVisible();
      await expect(page.locator('.customer-status-pill')).toHaveText('أُلغي الطلب');
      await page.reload();
      await expect(page.locator('.customer-status-pill')).toHaveText('أُلغي الطلب');
      await page.getByRole('button', { name: 'تحديث الحالة', exact: true }).click();
      await expect(page.getByRole('button', { name: 'تحديث الحالة', exact: true })).toBeEnabled();
      await expect(page.locator('.customer-status-pill')).toHaveText('أُلغي الطلب');
      await mkdir('docs/audit/business-20261025/screenshots', { recursive: true });
      await page.screenshot({ path: 'docs/audit/business-20261025/screenshots/public-order-tracking.png', fullPage: true });
      await page.goto(new URL(firstLink, base).href);
      await expect(page.locator('.server-error')).toContainText('رابط متابعة الطلب غير صالح');
      await expect(page.locator('.customer-status-pill')).toHaveCount(0);
      assert.deepEqual(errors, []);
      await writeFile('docs/audit/business-20261025/public-order-tracking-browser.json', JSON.stringify({
        at: new Date().toISOString(), syntheticDataOnly: true, applicationApisMocked: false, providerCalls: false,
        authenticatedStaffOrCustomerSessionSeeded: false, path: '/track/[token]', persistedStatus: 'CANCELLED',
        refreshPassed: true, manualRefreshPassed: true, obsoleteTokenRejected: true, uncaughtJavaScriptErrors: errors
      }, null, 2) + '\n');
    } finally { await browser.close(); }
  });
}
