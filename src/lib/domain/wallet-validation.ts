import { DEFAULT_MERCHANT_PHONE } from '@/lib/wallet-constants';
import { walletProviders, type CreateTransferInput, type IncomingWalletSms, type ParsedSms, type WalletCheckoutDraft } from '@/lib/domain/wallet-types';

const invalid = (message: string): never => { throw new Error(`VALIDATION:${message}`); };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const phonePattern = /^01[0125][0-9]{8}$/;

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return invalid('Expected an object.');
  return value as Record<string, unknown>;
}

function strictKeys(value: Record<string, unknown>, allowed: readonly string[]): void {
  if (Object.keys(value).some(key => !allowed.includes(key))) invalid('Unknown wallet request field.');
}

function text(value: unknown, label: string, max: number, optional = false): string {
  if (value === undefined && optional) return '';
  if (typeof value !== 'string' || value.length > max || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value)) return invalid(`${label} is invalid.`);
  const result = value.trim();
  if (!result && !optional) return invalid(`${label} is required.`);
  return result;
}

function optionalId(value: unknown, label: string): string | undefined {
  if (value === undefined) return undefined;
  const result = text(value, label, 36);
  if (!uuid.test(result)) return invalid(`${label} is invalid.`);
  return result.toLowerCase();
}

export function walletAmount(value: unknown): number {
  if ((typeof value !== 'number' && typeof value !== 'string') || !/^\d{1,10}(?:\.\d{1,4})?$/.test(String(value))) return invalid('Amount must be a positive decimal with at most four decimal places.');
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount <= 0 || amount > 9_999_999_999) return invalid('Amount is outside the allowed range.');
  return amount;
}

export function parseWalletCreate(value: unknown): CreateTransferInput {
  const body = object(value);
  // merchantPhone and metadata are bounded compatibility fields from the POS;
  // neither field determines the receiving account or audit identity.
  strictKeys(body, ['provider', 'senderPhone', 'amount', 'referenceNumber', 'saleId', 'onlineOrderId', 'notes', 'confirmed', 'merchantPhone', 'metadata']);
  const saleId = optionalId(body.saleId, 'Sale');
  const onlineOrderId = optionalId(body.onlineOrderId, 'Online order');
  if (Boolean(saleId) === Boolean(onlineOrderId)) return invalid('Select exactly one sale or online order.');
  return { ...walletDraftFields(body), saleId, onlineOrderId };
}

/** The checkout route supplies the newly saved sale; clients cannot link another target. */
export function parseWalletCheckoutDraft(value: unknown): WalletCheckoutDraft {
  const body = object(value);
  strictKeys(body, ['provider', 'senderPhone', 'amount', 'referenceNumber', 'notes', 'confirmed', 'merchantPhone', 'metadata']);
  return walletDraftFields(body);
}

export function configuredMerchantPhones(): string[] {
  const raw = (process.env.MERCHANT_WALLET_PHONES || process.env.MERCHANT_WALLET_PHONE || '').trim();
  if (!raw) return [DEFAULT_MERCHANT_PHONE];
  const parsed = raw.split(',').map(v => v.trim()).filter(v => phonePattern.test(v));
  return parsed.length ? parsed : [DEFAULT_MERCHANT_PHONE];
}

export function primaryMerchantPhone(): string {
  return configuredMerchantPhones()[0] || DEFAULT_MERCHANT_PHONE;
}

function walletDraftFields(body: Record<string, unknown>): WalletCheckoutDraft {
  const provider = body.provider === undefined ? 'VODAFONE_CASH' : body.provider;
  if (!walletProviders.some(item => item === provider)) return invalid('Wallet provider is invalid.');
  const senderPhone = text(body.senderPhone, 'Sender phone', 11, true);
  if (senderPhone && !phonePattern.test(senderPhone)) return invalid('Sender phone is invalid.');
  const referenceNumber = text(body.referenceNumber, 'Reference', 120, true).toUpperCase();
  if (referenceNumber && !/^[A-Z0-9-]{3,120}$/.test(referenceNumber)) return invalid('Reference is invalid.');
  if (body.confirmed !== undefined && typeof body.confirmed !== 'boolean') return invalid('Confirmed must be a boolean.');
  if (body.merchantPhone !== undefined && !configuredMerchantPhones().includes(text(body.merchantPhone, 'Merchant phone', 11))) return invalid('Receiving account is invalid.');
  if (body.metadata !== undefined) {
    const metadata = object(body.metadata);
    strictKeys(metadata, ['cashier']);
    text(metadata.cashier, 'Cashier label', 150, true);
  }
  return {
    provider: provider as CreateTransferInput['provider'],
    merchantPhone: body.merchantPhone === undefined ? primaryMerchantPhone() : text(body.merchantPhone, 'Merchant phone', 11),
    senderPhone, amount: walletAmount(body.amount),
    referenceNumber: referenceNumber || undefined,
    notes: text(body.notes, 'Notes', 1000, true) || undefined, confirmed: body.confirmed === true,
  };
}

export function parseWalletAction(value: unknown): { transferId: string; action: 'CONFIRM' | 'REJECT'; notes?: string } {
  const body = object(value);
  strictKeys(body, ['transferId', 'action', 'notes']);
  const transferId = optionalId(body.transferId, 'Transfer');
  if (!transferId) return invalid('Transfer is required.');
  if (body.action !== 'CONFIRM' && body.action !== 'REJECT') return invalid('Action must be CONFIRM or REJECT.');
  return { transferId, action: body.action, notes: text(body.notes, 'Notes', 1000, true) || undefined };
}

export function parseWalletPage(params: URLSearchParams): { limit: number; offset: number } {
  for (const key of params.keys()) if (!['limit', 'offset'].includes(key) || params.getAll(key).length !== 1) return invalid('Unknown or repeated pagination field.');
  const number = (key: string, fallback: number, min: number, max: number) => {
    const raw = params.get(key);
    if (raw === null) return fallback;
    if (!/^\d{1,6}$/.test(raw)) return invalid('Pagination is invalid.');
    const result = Number(raw);
    if (!Number.isSafeInteger(result) || result < min || result > max) return invalid('Pagination is outside the allowed range.');
    return result;
  };
  return { limit: number('limit', 50, 1, 200), offset: number('offset', 0, 0, 100_000) };
}

export function parseIncomingWalletSms(value: unknown, aliases = false): IncomingWalletSms {
  const body = object(value);
  const messageFields = aliases ? ['body', 'message', 'smsBody', 'text'] : ['body'];
  strictKeys(body, ['phone', 'sender', ...messageFields]);
  const present = messageFields.filter(key => body[key] !== undefined);
  if (present.length !== 1) return invalid('Provide exactly one SMS body.');
  const phone = body.phone === undefined ? primaryMerchantPhone() : text(body.phone, 'Receiving phone', 11);
  if (!configuredMerchantPhones().includes(phone)) return invalid('Receiving account is invalid.');
  return { phone, sender: body.sender === undefined ? 'Wallet provider' : text(body.sender, 'Sender', 80), body: text(body[present[0]], 'SMS', 2000) };
}

export function parseEgyptianWalletSms(smsBody: string): ParsedSms {
  const normalized = smsBody
    .replace(/[٠-٩]/g, digit => String(digit.charCodeAt(0) - 0x0660))
    .replace(/٫/g, '.');
  const provider = /انستاباي|instapay|insta pay/i.test(normalized) ? 'INSTAPAY'
    : /اتصالات|etisalat/i.test(normalized) ? 'ETISALAT_CASH'
    : /اورنج|أورنج|orange/i.test(normalized) ? 'ORANGE_CASH'
    : /وي باي|we pay/i.test(normalized) ? 'WE_PAY'
    : /فودافون|vodafone/i.test(normalized) ? 'VODAFONE_CASH'
    : /\b(?:cib|nbe|banque\s+misr|qnb|alexbank|bank\s+wallet)\b|بنك\s+(?:مصر|الأهلي|القاهرة)|البنك\s+الأهلي|محفظة\s+بنكية/i.test(normalized) ? 'BANK_WALLET' : null;
  // Unknown providers and outgoing/debit messages never authorize a payment.
  const incoming = /تم\s+(?:استلام|إستلام|استقبال)|(?:received|credited)\b|تم تحويل.{0,40}(?:إلى|الى) حسابك/i.test(normalized);
  const outgoing = /تم\s+(?:إرسال|ارسال|خصم|سحب)|\b(?:sent|debited|withdrawn)\b/i.test(normalized);
  const amountText = normalized.replace(/(?<=\d)[,٬](?=\d{3}(?:[^\d]|$))/g, '');
  const amounts = [
    ...amountText.matchAll(/(?:^|[^0-9.])([0-9]{1,10}(?:\.[0-9]{1,4})?)\s*(?:ج\.?\s*م|جم|جنيه|egp)/giu),
    ...amountText.matchAll(/(?:^|[^\p{L}\p{N}])(?:egp|ج\.?\s*م|جم|جنيه)\s*([0-9]{1,10}(?:\.[0-9]{1,4})?)(?=$|[^0-9.])/giu),
  ];
  // A second currency value can be a fee or available balance: require manual review.
  const amount = amounts.length === 1 && provider && incoming && !outgoing ? Number(amounts[0][1]) : null;
  const phoneMatch = normalized.match(/(?:رقم|من|محفظة|from)\s*(01[0125][0-9]{8})/i);
  const refMatch = normalized.match(/(?:كود العملية|رقم العملية|مرجع|المرجع|operation|reference|ref|trx)[:\s]+([A-Za-z0-9-]{3,120})(?=$|[\s.,،])/i);
  return { provider: provider ?? 'BANK_WALLET', amount: amount && amount > 0 ? amount : null, senderPhone: phoneMatch?.[1] ?? null, reference: refMatch?.[1].toUpperCase() ?? null };
}
