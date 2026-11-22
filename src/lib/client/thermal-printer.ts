export interface ReceiptItem {
  name: string;
  quantity: number;
  unitPrice: number;
  total: number;
}

export interface ReceiptData {
  companyName: string;
  branchName: string;
  taxNumber?: string;
  invoiceNumber: string;
  cashierName?: string;
  date: string;
  items: ReceiptItem[];
  subtotal: number;
  discountTotal?: number;
  taxTotal?: number;
  total: number;
  paymentMethod: string;
  notes?: string;
  qrData?: string;
  footerMessage?: string;
}

/**
 * Builds raw ESC/POS byte array for thermal printers (80mm or 58mm).
 */
export function generateEscPos(data: ReceiptData, width: 80 | 58 = 80): Uint8Array {
  const printedText = [data.companyName, data.branchName, data.taxNumber, data.invoiceNumber, data.date,
    data.cashierName, data.paymentMethod, data.footerMessage, ...data.items.map(item => item.name)].filter(Boolean).join('\n');
  // A raw printer's Arabic/codepage support is model-specific. Never truncate
  // Unicode into unrelated command bytes or send embedded ESC/POS controls.
  if (/[^\x09\x0a\x0d\x20-\x7e]/.test(printedText)) {
    throw new Error('الطباعة المباشرة الحالية تدعم النص الإنجليزي البسيط فقط. استخدم الطباعة الحرارية عبر المتصفح للنص العربي أو الرموز.');
  }
  const bytes: number[] = [];
  const charsPerLine = width === 80 ? 48 : 32;

  // ESC @: Initialize printer
  bytes.push(0x1B, 0x40);

  // Center alignment
  bytes.push(0x1B, 0x61, 0x01);

  // Double size for store header
  bytes.push(0x1D, 0x21, 0x11);
  appendAscii(bytes, `${data.companyName}\n`);

  // Normal size
  bytes.push(0x1D, 0x21, 0x00);
  appendAscii(bytes, `${data.branchName}\n`);
  if (data.taxNumber) {
    appendAscii(bytes, `VAT: ${data.taxNumber}\n`);
  }

  // Divider
  appendAscii(bytes, '-'.repeat(charsPerLine) + '\n');

  // Left align
  bytes.push(0x1B, 0x61, 0x00);
  appendAscii(bytes, `Inv: ${data.invoiceNumber}\n`);
  appendAscii(bytes, `Date: ${data.date}\n`);
  if (data.cashierName) {
    appendAscii(bytes, `Cashier: ${data.cashierName}\n`);
  }

  // Table header
  appendAscii(bytes, '-'.repeat(charsPerLine) + '\n');
  if (width === 80) {
    appendAscii(bytes, padRight('Item', 22) + padRight('Qty', 6) + padRight('Price', 10) + padLeft('Total', 10) + '\n');
  } else {
    appendAscii(bytes, padRight('Item', 14) + padRight('Qty', 4) + padLeft('Total', 14) + '\n');
  }
  appendAscii(bytes, '-'.repeat(charsPerLine) + '\n');

  // Items
  for (const item of data.items) {
    const totalStr = item.total.toFixed(2);
    if (width === 80) {
      const line = padRight(item.name.slice(0, 21), 22) +
        padRight(String(item.quantity), 6) +
        padRight(item.unitPrice.toFixed(2), 10) +
        padLeft(totalStr, 10);
      appendAscii(bytes, line + '\n');
    } else {
      const line = padRight(item.name.slice(0, 13), 14) +
        padRight(String(item.quantity), 4) +
        padLeft(totalStr, 14);
      appendAscii(bytes, line + '\n');
    }
  }

  appendAscii(bytes, '-'.repeat(charsPerLine) + '\n');

  // Summary lines
  bytes.push(0x1B, 0x61, 0x02); // Right align
  appendAscii(bytes, `Subtotal: ${data.subtotal.toFixed(2)} EGP\n`);
  if (data.discountTotal && data.discountTotal > 0) {
    appendAscii(bytes, `Discount: -${data.discountTotal.toFixed(2)} EGP\n`);
  }
  if (data.taxTotal && data.taxTotal > 0) {
    appendAscii(bytes, `Tax: ${data.taxTotal.toFixed(2)} EGP\n`);
  }

  // Double height for TOTAL
  bytes.push(0x1B, 0x45, 0x01); // Bold on
  bytes.push(0x1D, 0x21, 0x01); // Double height
  appendAscii(bytes, `TOTAL: ${data.total.toFixed(2)} EGP\n`);
  bytes.push(0x1D, 0x21, 0x00); // Normal
  bytes.push(0x1B, 0x45, 0x00); // Bold off

  appendAscii(bytes, `Payment: ${data.paymentMethod}\n`);

  // Footer / Center
  bytes.push(0x1B, 0x61, 0x01);
  appendAscii(bytes, '-'.repeat(charsPerLine) + '\n');
  appendAscii(bytes, (data.footerMessage || 'Thank you for your visit!') + '\n');

  // Feed 4 lines and cut paper
  bytes.push(0x1B, 0x64, 0x04);
  bytes.push(0x1D, 0x56, 0x41, 0x03);

  // Optional: kick cash drawer (pin 2)
  bytes.push(0x1B, 0x70, 0x00, 0x19, 0xFA);

  return new Uint8Array(bytes);
}

function appendAscii(bytes: number[], str: string) {
  for (let i = 0; i < str.length; i++) {
    bytes.push(str.charCodeAt(i) & 0xff);
  }
}

function padRight(str: string, len: number): string {
  return (str + ' '.repeat(len)).slice(0, len);
}

function padLeft(str: string, len: number): string {
  return (' '.repeat(len) + str).slice(-len);
}

/**
 * Prints directly to a connected USB/Serial thermal printer via WebSerial API.
 * Instant and silent without opening a browser print dialog!
 */
export async function printDirectWebSerial(data: ReceiptData, width: 80 | 58 = 80): Promise<boolean> {
  const rawBytes = generateEscPos(data, width);
  type SerialWriter = { write: (data: Uint8Array) => Promise<void>; releaseLock: () => void };
  type SerialPort = { open: (options: { baudRate: number }) => Promise<void>; writable: { getWriter: () => SerialWriter } | null; close: () => Promise<void> };
  const nav = navigator as unknown as { serial?: { requestPort: () => Promise<SerialPort> } };
  if (!nav.serial) {
    throw new Error('WebSerial غير مدعوم في هذا المتصفح. استخدم Google Chrome أو Microsoft Edge للطباعة المباشرة.');
  }

  const port = await nav.serial.requestPort();
  let opened = false;
  let writer: SerialWriter | undefined;
  let failed = false;
  let failure: unknown;
  const rememberFailure = (error: unknown) => { if (!failed) { failed = true; failure = error; } };
  try {
    await port.open({ baudRate: 9600 });
    opened = true;
    if (!port.writable) throw new Error('تعذر فتح قناة إرسال البيانات للطابعة.');
    writer = port.writable.getWriter();
    await writer.write(rawBytes);
  } catch (error) {
    rememberFailure(error);
  } finally {
    try { writer?.releaseLock(); } catch (error) { rememberFailure(error); }
    if (opened) {
      try { await port.close(); } catch (error) { rememberFailure(error); }
    }
  }
  if (failed) throw failure;
  return true;
}

function escapeReceiptText(value: unknown): string {
  return String(value).replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]!));
}

/** Business text must remain text even in the isolated browser print document. */
export function buildThermalReceiptHtml(data: ReceiptData, width: '80mm' | '58mm' = '80mm'): string {
  width = width === '58mm' ? '58mm' : '80mm';
  const itemsHtml = data.items.map(item => `
      <tr>
        <td style="text-align: right; padding: 3px 0;">${escapeReceiptText(item.name)}</td>
        <td style="text-align: center; padding: 3px 0;">${escapeReceiptText(item.quantity)}</td>
        <td style="text-align: center; padding: 3px 0;">${item.unitPrice.toFixed(2)}</td>
        <td style="text-align: left; padding: 3px 0; font-weight: bold;">${item.total.toFixed(2)}</td>
      </tr>
    `).join('');
  return `
      <!DOCTYPE html>
      <html dir="rtl" lang="ar">
      <head>
        <meta charset="utf-8">
        <title>فاتورة ${escapeReceiptText(data.invoiceNumber)}</title>
        <style>
          @page { margin: 0; size: ${width} auto; }
          body {
            font-family: 'Cairo', Tahoma, Arial, sans-serif;
            width: ${width}; margin: 0; padding: 8px;
            font-size: ${width === '80mm' ? '12px' : '10px'};
            line-height: 1.3; color: #000; background: #fff;
          }
          .center { text-align: center; }
          .bold { font-weight: bold; }
          .header-title { font-size: ${width === '80mm' ? '17px' : '14px'}; font-weight: bold; margin-bottom: 2px; }
          .divider { border-top: 1px dashed #000; margin: 6px 0; }
          .row { display: flex; justify-content: space-between; margin: 2px 0; }
          table { width: 100%; border-collapse: collapse; margin: 4px 0; font-size: inherit; }
          th { border-bottom: 1px solid #000; padding: 3px 0; font-weight: bold; }
          .total-row { font-size: ${width === '80mm' ? '15px' : '13px'}; font-weight: bold; margin: 4px 0; }
        </style>
      </head>
      <body>
        <div class="center">
          <div class="header-title">${escapeReceiptText(data.companyName)}</div>
          <div>${escapeReceiptText(data.branchName)}</div>
          ${data.taxNumber ? `<div>الرقم الضريبي: ${escapeReceiptText(data.taxNumber)}</div>` : ''}
        </div>
        <div class="divider"></div>
        <div class="row"><span>رقم الفاتورة:</span><b>${escapeReceiptText(data.invoiceNumber)}</b></div>
        <div class="row"><span>التاريخ:</span><span>${escapeReceiptText(data.date)}</span></div>
        ${data.cashierName ? `<div class="row"><span>الكاشير:</span><span>${escapeReceiptText(data.cashierName)}</span></div>` : ''}
        <div class="divider"></div>
        <table>
          <thead><tr><th style="text-align: right;">الصنف</th><th style="text-align: center;">الكمية</th><th style="text-align: center;">السعر</th><th style="text-align: left;">الإجمالي</th></tr></thead>
          <tbody>${itemsHtml}</tbody>
        </table>
        <div class="divider"></div>
        <div class="row"><span>المجموع الفرعي:</span><span>${data.subtotal.toFixed(2)} ج.م</span></div>
        ${data.discountTotal ? `<div class="row"><span>الخصم:</span><span>-${data.discountTotal.toFixed(2)} ج.م</span></div>` : ''}
        ${data.taxTotal ? `<div class="row"><span>ضريبة القيمة المضافة:</span><span>${data.taxTotal.toFixed(2)} ج.م</span></div>` : ''}
        <div class="divider"></div>
        <div class="row total-row"><span>الإجمالي النهائي:</span><span>${data.total.toFixed(2)} ج.م</span></div>
        <div class="row"><span>طريقة الدفع:</span><b>${escapeReceiptText(data.paymentMethod)}</b></div>
        <div class="divider"></div>
        <div class="center" style="font-size: 0.9em; margin-top: 6px;">${escapeReceiptText(data.footerMessage || 'شكرًا لزيارتكم!')}</div>
      </body>
      </html>
    `;
}

/**
 * High-precision browser print layout for 80mm or 58mm thermal rolls.
 * Creates an invisible iframe to print cleanly without polluting the main window.
 */
export function printThermalViaBrowser(data: ReceiptData, width: '80mm' | '58mm' = '80mm'): Promise<void> {
  return new Promise((resolve, reject) => {
    const html = buildThermalReceiptHtml(data, width);
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = 'none';

    document.body.appendChild(iframe);

    const doc = iframe.contentWindow?.document;
    if (!doc) {
      document.body.removeChild(iframe);
      reject(new Error('تعذر تجهيز نافذة الطباعة. أعد المحاولة.'));
      return;
    }

    try {
      doc.open();
      doc.write(html);
      doc.close();
    } catch (error) {
      iframe.remove();
      reject(error);
      return;
    }

    iframe.contentWindow?.focus();
    setTimeout(() => {
      try {
        if (!iframe.contentWindow) throw new Error('تعذر فتح نافذة الطباعة.');
        iframe.contentWindow.print();
      } catch (err) {
        reject(err);
      } finally {
        setTimeout(() => {
          if (document.body.contains(iframe)) {
            document.body.removeChild(iframe);
          }
          resolve();
        }, 1000);
      }
    }, 250);
  });
}
