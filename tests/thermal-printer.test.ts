import assert from 'node:assert/strict';
import test from 'node:test';
import { buildThermalReceiptHtml, generateEscPos, printDirectWebSerial, type ReceiptData } from '../src/lib/client/thermal-printer';

const receipt: ReceiptData = {
  companyName: 'Shop', branchName: 'Main', invoiceNumber: 'SAL-1', date: '2026-10-22',
  items: [{ name: 'Item', quantity: 2, unitPrice: 5, total: 10 }],
  subtotal: 10, total: 10, paymentMethod: 'CARD',
};

test('thermal print document keeps all stored receipt text inert and preserves totals', () => {
  const attack = '</title><img src="https://example.test/beacon" onerror="alert(1)"><script>bad()</script>&\'';
  const html = buildThermalReceiptHtml({ ...receipt,
    companyName: attack, branchName: attack, taxNumber: attack, invoiceNumber: attack,
    cashierName: attack, date: attack, paymentMethod: attack, footerMessage: attack,
    items: [{ ...receipt.items[0], name: attack }],
  });
  assert.ok(!html.includes('<img') && !html.includes('<script') && !html.includes(attack));
  assert.equal(html.split('&lt;/title&gt;').length - 1, 10);
  assert.match(html, /&quot;/);
  assert.match(html, /&amp;&#39;/);
  assert.match(html, /10\.00 ج\.م/);
  assert.match(html, /background: #fff/);
});

test('thermal print paper size is restricted to the two supported widths', () => {
  assert.match(buildThermalReceiptHtml(receipt, '58mm'), /size: 58mm auto/);
  const html = buildThermalReceiptHtml(receipt, '80mm; } body{display:none}' as '80mm');
  assert.match(html, /size: 80mm auto/);
  assert.ok(!html.includes('display:none'));
});

test('raw printing rejects Arabic, unsupported symbols and injected printer commands before a device prompt', async () => {
  for (const name of ['منتج عربي', 'Item 🛒', 'Item\u001bp']) {
    const input = { ...receipt, items: [{ ...receipt.items[0], name }] };
    assert.throws(() => generateEscPos(input), /عبر المتصفح/);
    await assert.rejects(printDirectWebSerial(input), /عبر المتصفح/);
  }
  assert.ok(buildThermalReceiptHtml({ ...receipt, companyName: 'متجر عربي' }).includes('متجر عربي'));
});

test('direct serial print obtains the real writable stream and always cleans up opened resources', async t => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  try {
    const cases = ['success', 'open', 'missing-stream', 'get-writer', 'write', 'release', 'close', 'write-and-cleanup'] as const;
    for (const problem of cases) {
      await t.test(problem, async () => {
        const calls: string[] = [];
        const primary = new Error(problem);
        let output: Uint8Array | undefined;
        const port = {
          async open(options: { baudRate: number }) { calls.push('open'); assert.equal(options.baudRate, 9600); if (problem === 'open') throw primary; },
          writable: problem === 'missing-stream' ? null : { getWriter() {
            calls.push('get-writer');
            if (problem === 'get-writer') throw primary;
            return {
              async write(bytes: Uint8Array) { calls.push('write'); output = bytes; if (problem === 'write' || problem === 'write-and-cleanup') throw primary; },
              releaseLock() { calls.push('release'); if (problem === 'release') throw primary; if (problem === 'write-and-cleanup') throw new Error('secondary release failure'); },
            };
          } },
          async close() { calls.push('close'); if (problem === 'close') throw primary; if (problem === 'write-and-cleanup') throw new Error('secondary close failure'); },
        };
        Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { serial: { async requestPort() { calls.push('request'); return port; } } } });
        if (problem === 'success') {
          assert.equal(await printDirectWebSerial(receipt), true);
          assert.deepEqual(output, generateEscPos(receipt));
          assert.deepEqual(calls, ['request', 'open', 'get-writer', 'write', 'release', 'close']);
        } else {
          await assert.rejects(printDirectWebSerial(receipt), error => problem === 'missing-stream' ? error instanceof Error : error === primary);
          assert.equal(calls.includes('close'), problem !== 'open');
          if (calls.includes('write')) assert.ok(calls.includes('release'));
        }
      });
    }
  } finally {
    if (original) Object.defineProperty(globalThis, 'navigator', original);
    else Reflect.deleteProperty(globalThis, 'navigator');
  }
});
