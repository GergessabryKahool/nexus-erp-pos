import assert from "node:assert/strict";
import { allocateDiscount, calculateTicket, repriceCart } from '../src/lib/domain/ticket';
import test from "node:test";
import { assertSameOrigin, positiveNumber, readJsonObject } from '../src/lib/server/http';
import { trustedClientAddress } from '../src/lib/security/trusted-client-address';

test('mutation payloads reject null, arrays, scalars and malformed JSON before changing data', async () => {
  for (const body of ['null','[]','true','42','"text"','{']) {
    await assert.rejects(readJsonObject(new Request('http://localhost/api/test',{method:'POST',headers:{'Content-Type':'application/json'},body})));
  }
  assert.deepEqual(await readJsonObject(new Request('http://localhost/api/test',{method:'POST',headers:{'Content-Type':'application/json'},body:'{"quantity":2}'})),{quantity:2});
  await assert.rejects(readJsonObject(new Request('http://localhost/api/test',{method:'POST',headers:{'Content-Type':'text/plain'},body:'{}'})),/Content-Type/);
  await assert.rejects(readJsonObject(new Request('http://localhost/api/test',{method:'POST',headers:{'Content-Type':'application/json','Content-Length':'3145729'},body:'{}'})),/3 MB/);
});

test('client IP extraction trusts only the configured proxy depth', () => {
  assert.equal(trustedClientAddress('203.0.113.8, 10.0.0.2', '1'), '10.0.0.2');
  assert.equal(trustedClientAddress('203.0.113.8, 10.0.0.2', '2'), '203.0.113.8');
  assert.equal(trustedClientAddress('spoofed, 203.0.113.8, 10.0.0.2', '2'), '203.0.113.8');
  assert.equal(trustedClientAddress('203.0.113.8, 10.0.0.2', undefined), null);
  assert.equal(trustedClientAddress('203.0.113.8, 10.0.0.2', '0'), null);
  assert.equal(trustedClientAddress('not-an-ip, 10.0.0.2', '2'), null);
});

test('state-changing API requests require a same-origin browser request', () => {
  assert.doesNotThrow(() => assertSameOrigin(new Request('https://pos.example/api/sales', {
    method: 'POST', headers: { Origin: 'https://pos.example', Host: 'pos.example' }
  })));
  for (const headers of [
    new Headers({ Origin: 'https://attacker.example', Host: 'pos.example' }),
    new Headers({ Origin: 'https://pos.example', Host: 'other.example' }),
    new Headers({ Host: 'pos.example' })
  ]) assert.throws(() => assertSameOrigin(new Request('https://pos.example/api/sales', { method: 'POST', headers })));
});

test('positive quantities cannot coerce booleans, arrays or objects into stock', () => {
  for (const value of [true,false,null,[],[1],{},'', ' ',0,-1,Infinity,NaN]) assert.throws(()=>positiveNumber(value,'Quantity'));
  assert.equal(positiveNumber('0.125','Quantity'),0.125);
});

process.env.SESSION_SECRET =
  "test-only-session-secret-with-at-least-thirty-two-characters";

import { applyPricingRule } from "../src/lib/domain/pricing";
import { assertQuantityForUnit } from "../src/lib/domain/units";
import { canRestaurantOrderTransition } from "../src/lib/domain/restaurant";
import { calculateReturnAmount } from "../src/lib/domain/returns";
import { parseCsvRecords } from "../src/lib/domain/csv";
import { canTransferTransition } from "../src/lib/domain/transfers";
import { permissionCatalog } from "../src/lib/permissions";
import { hashPassword, verifyPassword } from "../src/lib/security/passwords";
import { newPasswordValue } from '../src/lib/security/password-policy';

test('password policy accepts eight characters without complexity rules and preserves exact input', async()=>{
  for(const value of ['12345678',' pass123','ثمانحروف'])assert.equal(newPasswordValue(value),value);
  for(const value of ['1234567',' '.repeat(8),'x'.repeat(257),null,false,12345678,[]])assert.throws(()=>newPasswordValue(value));
  const hashed=await hashPassword(' pass123');assert.equal(await verifyPassword(' pass123',hashed),true);assert.equal(await verifyPassword('pass123',hashed),false);
});
import {
  createPasswordResetToken,
  fingerprintResetEmail,
  hashPasswordResetToken,
  passwordResetLink,
} from "../src/lib/security/password-reset";
import { createSession, readSession } from "../src/lib/security/session";
import { readUnsubscribeToken, unsubscribeToken } from "../src/lib/security/unsubscribe";
import {
  backendCredentialVersion,
  createBackendAccessSession,
  readBackendAccessSession
} from "../src/lib/security/backend-access";
import { shouldUseSecureCookie } from "../src/lib/security/cookies";
import { customerMessageProviderConfigured, normalizeCustomerPhone } from "../src/lib/server/customer-messages";
import {
  assertActorBranch,
  assertPermissionGrant,
  AuthorizationError,
  type Actor,
} from "../src/lib/server/auth";
import {
  nonNegativeNumber,
  validateSaleInput,
} from "../src/lib/domain/validation";
import { connectedView } from "../src/lib/view-routing";
import { defaultReportDates } from '../src/lib/report-dates';

test('report dates follow Cairo midnight in summer and winter and subtract calendar days', () => {
  assert.deepEqual(defaultReportDates(new Date('2026-10-03T20:59:59Z')), { from: '2026-09-03', to: '2026-10-03' });
  assert.deepEqual(defaultReportDates(new Date('2026-10-03T21:00:00Z')), { from: '2026-09-04', to: '2026-10-04' });
  assert.deepEqual(defaultReportDates(new Date('2024-02-29T22:00:00Z')), { from: '2024-01-31', to: '2024-03-01' });
  assert.deepEqual(defaultReportDates(new Date('2026-10-31T22:00:00Z')), { from: '2026-10-02', to: '2026-11-01' });
});

test("password hashes verify only the original password", async () => {
  const stored = await hashPassword("A local test password 123!");
  assert.equal(
    await verifyPassword("A local test password 123!", stored),
    true
  );
  assert.equal(await verifyPassword("wrong password", stored), false);
});

test("signed sessions reject tampering", () => {
  const { token } = createSession("user-id-123");
  assert.equal(readSession(token)?.sub, "user-id-123");
  assert.equal(readSession(`${token}x`), null);
});

test("unsubscribe tokens use the configured validated signing secret", () => {
  const originalSessionSecret = process.env.SESSION_SECRET;
  const originalAuthSecret = process.env.AUTH_SECRET;
  const customerId = "123e4567-e89b-12d3-a456-426614174000";

  try {
    delete process.env.SESSION_SECRET;
    process.env.AUTH_SECRET = "test-only-auth-secret-with-at-least-thirty-two-characters";

    const token = unsubscribeToken(customerId);
    assert.equal(readUnsubscribeToken(token), customerId);
    assert.equal(readUnsubscribeToken(`${token}x`), null);

    delete process.env.AUTH_SECRET;
    assert.throws(() => unsubscribeToken(customerId), /at least 32 characters/);
  } finally {
    if (originalSessionSecret === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = originalSessionSecret;
    if (originalAuthSecret === undefined) delete process.env.AUTH_SECRET;
    else process.env.AUTH_SECRET = originalAuthSecret;
  }
});

test("backend access sessions bind the user and backend password version", () => {
  const passwordHash = "stored-password-hash";
  const { token, maxAge } = createBackendAccessSession("user-id-123", passwordHash, 15);
  const session = readBackendAccessSession(token);
  assert.equal(maxAge, 900);
  assert.equal(session?.sub, "user-id-123");
  assert.equal(session?.credentialVersion, backendCredentialVersion(passwordHash));
  assert.equal(session?.credentialVersion === backendCredentialVersion("changed-password-hash"), false);
  assert.equal(readBackendAccessSession(`${token}x`), null);
});

test("password reset tokens are random, hashed, and linked safely", () => {
  const token = createPasswordResetToken();
  assert.equal(token.length >= 40, true);
  assert.notEqual(hashPasswordResetToken(token), token);
  assert.equal(
    fingerprintResetEmail("OWNER@example.com"),
    fingerprintResetEmail("owner@example.com")
  );
  assert.equal(
    passwordResetLink("https://pos.example", token),
    `https://pos.example/#reset=${token}`
  );
});

test("secure session cookies are always secure in production and on HTTPS", () => {
  assert.equal(
    shouldUseSecureCookie(
      new Request("http://localhost:3000/api/auth/login"),
      "production"
    ),
    true
  );
  assert.equal(
    shouldUseSecureCookie(
      new Request("http://192.168.1.4:3000/api/auth/login"),
      "production"
    ),
    true
  );
  assert.equal(
    shouldUseSecureCookie(
      new Request("http://pos.local/api/auth/login"),
      "production"
    ),
    true
  );
  assert.equal(
    shouldUseSecureCookie(
      new Request("http://pos.example.com/api/auth/login"),
      "production"
    ),
    true
  );
  assert.equal(
    shouldUseSecureCookie(
      new Request("http://pos.example.com/api/auth/login", {
        headers: { "x-forwarded-proto": "https" },
      }),
      "production"
    ),
    true
  );
  assert.equal(
    shouldUseSecureCookie(
      new Request("http://localhost:3000/api/auth/login"),
      "development"
    ),
    false
  );
  assert.equal(
    shouldUseSecureCookie(
      new Request("https://localhost:3000/api/auth/login"),
      "development"
    ),
    true
  );
});

test("customer phone normalization requires a valid international number", () => {
  assert.equal(normalizeCustomerPhone("+20 (100) 123-4567"), "201001234567");
  assert.equal(normalizeCustomerPhone("201001234567"), "201001234567");
  assert.throws(() => normalizeCustomerPhone("01001234567"), /رقم الهاتف/);
  assert.throws(() => normalizeCustomerPhone("+00"), /رقم الهاتف/);
});

test("customer message provider requires HTTPS, bearer token and an explicit channel", () => {
  const originalEndpoint = process.env.CUSTOMER_MESSAGE_ENDPOINT;
  const originalToken = process.env.CUSTOMER_MESSAGE_TOKEN;
  const originalChannel = process.env.CUSTOMER_MESSAGE_CHANNEL;
  try {
    process.env.CUSTOMER_MESSAGE_ENDPOINT = "http://messaging.example.test/send";
    process.env.CUSTOMER_MESSAGE_TOKEN = "test-token";
    process.env.CUSTOMER_MESSAGE_CHANNEL = "sms";
    assert.equal(customerMessageProviderConfigured(), false);
    process.env.CUSTOMER_MESSAGE_ENDPOINT = "https://messaging.example.test/send";
    assert.equal(customerMessageProviderConfigured(), true);
    process.env.CUSTOMER_MESSAGE_CHANNEL = "email";
    assert.equal(customerMessageProviderConfigured(), false);
  } finally {
    if (originalEndpoint === undefined) delete process.env.CUSTOMER_MESSAGE_ENDPOINT;
    else process.env.CUSTOMER_MESSAGE_ENDPOINT = originalEndpoint;
    if (originalToken === undefined) delete process.env.CUSTOMER_MESSAGE_TOKEN;
    else process.env.CUSTOMER_MESSAGE_TOKEN = originalToken;
    if (originalChannel === undefined) delete process.env.CUSTOMER_MESSAGE_CHANNEL;
    else process.env.CUSTOMER_MESSAGE_CHANNEL = originalChannel;
  }
});

test("pricing rules honor margin protection and never return negative prices", () => {
  assert.equal(
    applyPricingRule(100, 60, { ruleType: "PERCENT_DISCOUNT", value: 50 }),
    50
  );
  assert.equal(
    applyPricingRule(100, 60, {
      ruleType: "PERCENT_DISCOUNT",
      value: 50,
      minimumMarginPercent: 20,
    }),
    72
  );
  assert.equal(
    applyPricingRule(100, 60, { ruleType: "FIXED_DISCOUNT", value: 1000 }),
    0
  );
  assert.equal(
    applyPricingRule(101, 60, {
      ruleType: "FIXED_DISCOUNT",
      value: 2,
      roundingStep: 5,
    }),
    100
  );
});

test("returns only refund the unreturned quantity at the original line price", () => {
  assert.equal(calculateReturnAmount(4, 1, 2, 80), 40);
  assert.throws(
    () => calculateReturnAmount(4, 3, 2, 80),
    /unreturned sold quantity/
  );
  assert.throws(
    () => calculateReturnAmount(1, 0, 1.000001, 100),
    /unreturned sold quantity/
  );
  assert.throws(
    () => calculateReturnAmount(4, 0, 0, 80),
    /quantities and amount are invalid/
  );
  assert.throws(
    () => calculateReturnAmount(4, 0, 1e100, 80),
    /quantities and amount are invalid/
  );
  assert.throws(
    () => calculateReturnAmount(1, 0, 0.000001, 10),
    /non-zero refund/
  );
});

test("unit quantity validation enforces integer counts and unit decimal precision", () => {
  assert.doesNotThrow(() => assertQuantityForUnit(2, { dimension: "COUNT", decimalPrecision: 0 }));
  assert.doesNotThrow(() => assertQuantityForUnit(1.25, { dimension: "WEIGHT", decimalPrecision: 3 }));
  assert.throws(() => assertQuantityForUnit(0.5, { dimension: "COUNT", decimalPrecision: 0 }), /whole number/);
  assert.throws(() => assertQuantityForUnit(0.5, { dimension: "COUNT", decimalPrecision: 3 }), /whole number/);
  assert.throws(() => assertQuantityForUnit(0.1234, { dimension: "WEIGHT", decimalPrecision: 3 }), /3 decimal places/);
  assert.throws(() => assertQuantityForUnit(0.0000001, { dimension: "WEIGHT", decimalPrecision: 6 }), /between/);
  assert.throws(() => assertQuantityForUnit(1_000_001, { dimension: "WEIGHT", decimalPrecision: 3 }), /between/);
});

test("CSV parsing handles BOM, escaped quotes, and embedded newlines safely", () => {
  assert.deepEqual(
    parseCsvRecords('\uFEFFsku,notes\r\nA1,"needs ""care""\nthis week"\r\n'),
    [
      ["sku", "notes"],
      ["A1", 'needs "care"\nthis week'],
    ]
  );
  assert.throws(
    () => parseCsvRecords('sku,notes\nA1,"unfinished'),
    /unclosed quoted field/
  );
});

test("transfer lifecycle permits only controlled progression", () => {
  assert.equal(canTransferTransition("DRAFT", "PENDING_APPROVAL"), true);
  assert.equal(canTransferTransition("PENDING_APPROVAL", "APPROVED"), true);
  assert.equal(canTransferTransition("DRAFT", "RECEIVED"), false);
  assert.equal(canTransferTransition("RECEIVED", "IN_TRANSIT"), false);
});

test("restaurant lifecycle prevents skipping kitchen states", () => {
  assert.equal(canRestaurantOrderTransition("NEW", "CONFIRMED"), true);
  assert.equal(canRestaurantOrderTransition("CONFIRMED", "PREPARING"), true);
  assert.equal(canRestaurantOrderTransition("NEW", "COMPLETED"), false);
});

test("permission catalog includes the controls used by server routes", () => {
  for (const permission of [
    "backend.view",
    "backend.manage",
    "backend.maintenance",
    "backend.users",
    "backend.backup",
    "backend.audit",
    "users.manage",
    "sales.create",
    "inventory.adjust",
    "transfers.receive",
    "restaurant.orders",
  ]) {
    assert.equal(
      permissionCatalog.includes(
        permission as (typeof permissionCatalog)[number]
      ),
      true
    );
  }
});

test("branch-scoped users cannot use another branch", () => {
  const actor: Actor = {
    id: "user-1",
    username: "cashier",
    displayName: "Cashier",
    branchId: "branch-a",
    permissions: ["sales.create"],
  };
  assert.doesNotThrow(() => assertActorBranch(actor, "branch-a"));
  assert.throws(() => assertActorBranch(actor, "branch-b"), AuthorizationError);
});

test("cash and credit cannot bypass their required shift and customer", () => {
  const items = [{ quantity: 1 }];
  assert.throws(
    () =>
      validateSaleInput({ items, payments: [{ method: "CASH", amount: 100 }] }),
    /Open a shift/
  );
  assert.throws(
    () =>
      validateSaleInput({
        items,
        payments: [{ method: "CREDIT", amount: 100 }],
      }),
    /registered customer/
  );
  assert.doesNotThrow(() =>
    validateSaleInput({ items, payments: [{ method: "CARD", amount: 100 }] })
  );
});

test("sale validation rejects nonfinite discounts and invalid payment methods", () => {
  assert.throws(
    () =>
      validateSaleInput({
        items: [{ quantity: 1, discount: NaN }],
        payments: [{ method: "CARD", amount: 100 }],
      }),
    /Discount/
  );
  assert.throws(
    () =>
      validateSaleInput({
        items: [{ quantity: 1 }],
        payments: [{ method: "MADE_UP", amount: 100 }],
      }),
    /Payment/
  );
  assert.throws(
    () =>
      validateSaleInput({
        items: [{ quantity: 1 }],
        payments: [{ method: "CARD", amount: -1 }],
      }),
    /Payment/
  );
});

test("user managers cannot escalate beyond their own permissions", () => {
  const manager: Actor = {
    id: "manager",
    username: "manager",
    displayName: "Manager",
    branchId: "branch-a",
    permissions: ["users.manage", "sales.view"],
  };
  assert.throws(
    () => assertPermissionGrant(manager, ["system.admin"]),
    AuthorizationError
  );
  assert.doesNotThrow(() => assertPermissionGrant(manager, ["sales.view"]));
});

test("numeric inputs do not coerce empty strings, null, or booleans into money", () => {
  for (const value of ["", null, true, -1, Infinity, "NaN"])
    assert.throws(() => nonNegativeNumber(value, "Price"));
  assert.equal(nonNegativeNumber("12.50", "Price"), 12.5);
  assert.equal(nonNegativeNumber(undefined, "Cost", 0), 0);
});

test("core navigation resolves to server workspaces", () => {
  assert.deepEqual(connectedView("product-add"), {
    kind: "workflow",
    view: "products",
  });
  assert.deepEqual(connectedView("purchase-new"), {
    kind: "workflow",
    view: "purchases",
  });
  assert.deepEqual(connectedView("settings-users"), {
    kind: "workflow",
    view: "users",
  });
  assert.deepEqual(connectedView("customer-list"), {
    kind: "resource",
    view: "customers",
  });
});

test("session tokens reject appended data and bind the password version", () => {
  const first = createSession("user-123", "old-hash");
  const second = createSession("user-123", "new-hash");
  assert.equal(readSession(first.token + ".extra"), null);
  assert.notEqual(
    readSession(first.token)?.credentialVersion,
    readSession(second.token)?.credentialVersion
  );
});

test('small discounts remain nonnegative and sum exactly across multiple lines',()=>{
  const parts=allocateDiscount([1,1,1,1,1,1],0.0003);
  assert.ok(parts.every(value=>value>=0));assert.equal(Number(parts.reduce((a,b)=>a+b,0).toFixed(4)),0.0003);
  const ticket=calculateTicket([{price:0.3333,qty:3,taxRate:14},{price:1.7777,qty:2,taxRate:14}],0.025,0);
  assert.equal(ticket.total,Number(ticket.lines.reduce((sum,line)=>sum+line.total,0).toFixed(4)));
});
test('customer-to-cash repricing and held-cart restoration use canonical product identities',()=>{
  const cart=[{id:123,sku:'A',price:80,taxRate:14,qty:2}];
  const products=[{id:'server-uuid',sku:'A',name:'Server item',price:100,taxRate:14,hasPrice:true,salesUnitName:'Piece'}];
  const next=repriceCart(cart,products);assert.equal(next[0].price,100);assert.equal(next[0].id,'server-uuid');assert.equal(next[0].qty,2);assert.equal(cart[0].id,123);
  assert.throws(()=>repriceCart(cart,[]),/no longer available/);
});
