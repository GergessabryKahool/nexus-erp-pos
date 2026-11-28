import assert from 'node:assert/strict';
import test from 'node:test';
import { createDecipheriv, createHash } from 'node:crypto';
import { parseActionInput } from '../src/lib/domain/action-input';
import { actions } from '../src/lib/server/actions';
import { configuredMerchantPhones, parseEgyptianWalletSms, primaryMerchantPhone } from '../src/lib/domain/wallet-validation';
import { sealSecret, unsealSecret } from '../src/lib/security/sealed-secret';
import { encryptBackupPayload } from '../src/lib/server/backup';
import { assertSameOrigin } from '../src/lib/server/http';
import { LicenseConfigurationError, readLicenseInstanceSecret, readLicensePublicKey } from '../src/lib/security/license-keys';
import { flat } from '../src/features/retail/navigation';
import { actionViews, connectedView, existingServerViews, inventoryControlViews, resourceViews, workflowViews } from '../src/lib/view-routing';
import { resolveWorkspaceTab } from '../src/lib/client/workspace-navigation';
import { canReceiveRealtimeEvent } from '../src/lib/security/realtime-policy';
import * as purchasing from '../src/lib/domain/purchasing';

test('navigation leaves have unique IDs and view-routing contains no shadowed route entries', () => {
  const leafIds = flat.filter(item => !item.node.groupOnly && !item.node.children?.length).map(item => item.id);
  const duplicates = leafIds.filter((id, index) => leafIds.indexOf(id) !== index);
  assert.deepEqual(duplicates, []);
  assert.ok(leafIds.includes('pos-wallets'));
  assert.ok(leafIds.includes('wallet-payments'));
  assert.equal(connectedView('pos-wallets')?.view, 'wallet-payments');
  assert.equal(resolveWorkspaceTab('pos-wallets'), 'pos-wallets');

  const buckets: [string, string[]][] = [
    ['inventoryControlViews', inventoryControlViews],
    ...Object.entries(actionViews).map(([k, v]): [string, string[]] => [`actionViews.${k}`, v]),
    ...Object.entries(workflowViews).map(([k, v]): [string, string[]] => [`workflowViews.${k}`, v]),
    ...Object.entries(resourceViews).map(([k, v]): [string, string[]] => [`resourceViews.${k}`, v]),
  ];
  const seen = new Map<string, string>();
  for (const [bucket, ids] of buckets) {
    for (const id of ids) {
      assert.equal(seen.has(id), false, `Duplicate route id ${id} in ${bucket} and ${seen.get(id)}`);
      seen.set(id, bucket);
    }
  }
  for (const dedicated of existingServerViews) {
    assert.equal(connectedView(dedicated), null, `Dedicated server view ${dedicated} must not be shadowed by connectedView`);
  }
});

test('wallet SMS parser supports thousands separators, prefix currencies, bank wallets and env phones', () => {
  const commaSms = parseEgyptianWalletSms('تم استلام مبلغ 1,500.50 جنيه من رقم 01012345678 عبر فودافون كاش رقم العملية 992817');
  assert.equal(commaSms.provider, 'VODAFONE_CASH');
  assert.equal(commaSms.amount, 1500.5);
  assert.equal(commaSms.reference, '992817');

  const prefixBankSms = parseEgyptianWalletSms('Credited EGP 2,400 from 01012345678 via CIB Ref TX-778899');
  assert.equal(prefixBankSms.provider, 'BANK_WALLET');
  assert.equal(prefixBankSms.amount, 2400);
  assert.equal(prefixBankSms.reference, 'TX-778899');

  const previous = process.env.MERCHANT_WALLET_PHONES;
  try {
    process.env.MERCHANT_WALLET_PHONES = '01099998888, 01211112222';
    assert.deepEqual(configuredMerchantPhones(), ['01099998888', '01211112222']);
    assert.equal(primaryMerchantPhone(), '01099998888');
  } finally {
    if (previous === undefined) delete process.env.MERCHANT_WALLET_PHONES;
    else process.env.MERCHANT_WALLET_PHONES = previous;
  }
});

test('supplier-invoice action handles optional VAT input and enforces bounds', () => {
  const uuid = '22222222-2222-4222-8222-222222222222';
  const base = { requestKey: uuid, branchId: uuid, supplierId: uuid, number: 'INV-100', date: '2026-10-20', amount: 1140 };
  const withoutVat = parseActionInput(actions['supplier-invoice'].fields, base);
  assert.equal(withoutVat.optionalNumber('taxAmount'), 0);

  const withVat = parseActionInput(actions['supplier-invoice'].fields, { ...base, taxAmount: 140 });
  assert.equal(withVat.optionalNumber('taxAmount'), 140);

  assert.throws(() => parseActionInput(actions['supplier-invoice'].fields, { ...base, taxAmount: -5 }));
});

test('sealed secrets and backup archives encrypt at rest cleanly', () => {
  const prevSecret = process.env.SESSION_SECRET;
  const prevBackup = process.env.BACKUP_ENCRYPTION_KEY;
  try {
    process.env.SESSION_SECRET = 'test-session-secret-must-be-at-least-32-chars';
    const token = 'turbo_live_api_key_example_123456';
    const sealed = sealSecret(token, 'shipping_turbo.api_key');
    assert.ok(sealed.startsWith('enc:v1:'));
    assert.ok(!sealed.includes(token));
    assert.equal(unsealSecret(sealed, 'shipping_turbo.api_key'), token);
    assert.equal(unsealSecret('legacy-plaintext', 'shipping_turbo.api_key'), 'legacy-plaintext');
    assert.throws(() => unsealSecret(sealed, 'other_purpose'));

    delete process.env.BACKUP_ENCRYPTION_KEY;
    const raw = Buffer.from('PGDMP-TEST-PAYLOAD');
    assert.equal(encryptBackupPayload(raw, { requireEncryption: false }).encrypted, false);
    assert.throws(() => encryptBackupPayload(raw, { requireEncryption: true }), /required/);
    process.env.BACKUP_ENCRYPTION_KEY = 'REPLACE_WITH_BACKUP_ENCRYPTION_KEY_MIN_32_CHARS';
    assert.throws(() => encryptBackupPayload(raw, { requireEncryption: false }), /placeholder/);
    process.env.BACKUP_ENCRYPTION_KEY = 'too-short';
    assert.throws(() => encryptBackupPayload(raw, { requireEncryption: false }), /at least 32/);

    const backupKey = 'backup-encryption-test-key-32-chars-minimum';
    process.env.BACKUP_ENCRYPTION_KEY = backupKey;
    const enc = encryptBackupPayload(raw, { requireEncryption: true });
    assert.equal(enc.encrypted, true);
    assert.equal(enc.buffer.subarray(0, 5).toString('ascii'), 'ZENC1');

    const decipher = createDecipheriv(
      'aes-256-gcm',
      createHash('sha256').update(backupKey).digest(),
      enc.buffer.subarray(5, 17),
    );
    decipher.setAuthTag(enc.buffer.subarray(17, 33));
    const plain = Buffer.concat([decipher.update(enc.buffer.subarray(33)), decipher.final()]);
    assert.deepEqual(plain, raw);
  } finally {
    if (prevSecret === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = prevSecret;
    if (prevBackup === undefined) delete process.env.BACKUP_ENCRYPTION_KEY;
    else process.env.BACKUP_ENCRYPTION_KEY = prevBackup;
  }
});

test('assertSameOrigin respects reverse proxy headers only when TRUSTED_PROXY_HOPS is configured', () => {
  const prevHops = process.env.TRUSTED_PROXY_HOPS;
  try {
    delete process.env.TRUSTED_PROXY_HOPS;
    const proxiedReq = new Request('http://127.0.0.1:3000/api/auth/login', {
      headers: {
        host: '127.0.0.1:3000',
        origin: 'https://pos.example.com',
        'x-forwarded-proto': 'https',
        'x-forwarded-host': 'pos.example.com',
      },
    });
    assert.throws(() => assertSameOrigin(proxiedReq));

    process.env.TRUSTED_PROXY_HOPS = '1';
    assert.doesNotThrow(() => assertSameOrigin(proxiedReq));
  } finally {
    if (prevHops === undefined) delete process.env.TRUSTED_PROXY_HOPS;
    else process.env.TRUSTED_PROXY_HOPS = prevHops;
  }
});

test('production mode blocks DB license key fallbacks unless explicitly opted in', async () => {
  const prevEnv = process.env.NODE_ENV;
  const prevAllow = process.env.ALLOW_DB_LICENSE_KEYS;
  const prevPub = process.env.LICENSE_PUBLIC_KEY_PEM;
  const prevSecret = process.env.LICENSE_INSTANCE_SECRET;
  try {
    (process.env as Record<string, string | undefined>).NODE_ENV = 'production';
    delete process.env.ALLOW_DB_LICENSE_KEYS;
    delete process.env.LICENSE_PUBLIC_KEY_PEM;
    delete process.env.LICENSE_INSTANCE_SECRET;
    await assert.rejects(() => readLicensePublicKey(), LicenseConfigurationError);
    await assert.rejects(() => readLicenseInstanceSecret(), LicenseConfigurationError);
  } finally {
    if (prevEnv === undefined) delete (process.env as Record<string, string | undefined>).NODE_ENV;
    else (process.env as Record<string, string | undefined>).NODE_ENV = prevEnv;
    if (prevAllow === undefined) delete process.env.ALLOW_DB_LICENSE_KEYS;
    else process.env.ALLOW_DB_LICENSE_KEYS = prevAllow;
    if (prevPub === undefined) delete process.env.LICENSE_PUBLIC_KEY_PEM;
    else process.env.LICENSE_PUBLIC_KEY_PEM = prevPub;
    if (prevSecret === undefined) delete process.env.LICENSE_INSTANCE_SECRET;
    else process.env.LICENSE_INSTANCE_SECRET = prevSecret;
  }
});

test('dead legacy paySupplierInvoice helper is removed', () => {
  assert.equal('paySupplierInvoice' in purchasing, false);
});

test('shift and sale realtime events enforce permission and branch scope', () => {
  const b1 = '22222222-2222-4222-8222-222222222222';
  const b2 = '33333333-3333-4333-8333-333333333333';
  const cashier = { id: b1, username: 'c', displayName: 'Cashier', branchId: b1, permissions: ['cash.view', 'sales.create'] };
  assert.equal(canReceiveRealtimeEvent(cashier, { type: 'shift:open', payload: { branchId: b1 } }), true);
  assert.equal(canReceiveRealtimeEvent(cashier, { type: 'shift:cash', payload: { branchId: b1 } }), true);
  assert.equal(canReceiveRealtimeEvent(cashier, { type: 'shift:close', payload: { branchId: b1 } }), true);
  assert.equal(canReceiveRealtimeEvent(cashier, { type: 'sale:completed', payload: { branchId: b1 } }), true);
  assert.equal(canReceiveRealtimeEvent(cashier, { type: 'shift:close', payload: { branchId: b2 } }), false);
});
