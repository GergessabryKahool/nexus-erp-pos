import type { ResourceField } from '@/lib/server/resources';
import { requiredUuid } from '@/lib/server/http';

export type ActionValue = string | number | null;
export type ActionValues = Record<string, ActionValue>;
export type ActionResult = { id: string; [key: string]: unknown };

function invalid(label: string): never { throw new Error(`VALIDATION:${label} is invalid.`); }

export function actionDate(value: unknown, label: string): string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(value))
    || new Date(value).toISOString().slice(0, 10) !== value) return invalid(label);
  return value;
}

function actionText(value: unknown, label: string): string {
  if (typeof value !== 'string' || !value.trim() || value.length > 1000 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value)) return invalid(label);
  return value.trim();
}

/** Validated values remain explicit scalars. Typed access never asserts unknown as a DTO. */
export class ActionInput {
  constructor(private readonly fields: ActionValues, readonly requestKey: string) {}

  string(key: string): string {
    const value = this.fields[key];
    if (typeof value !== 'string') return invalid(key);
    return value;
  }

  optionalString(key: string): string | null {
    const value = this.fields[key];
    if (value === undefined || value === null) return null;
    if (typeof value !== 'string') return invalid(key);
    return value;
  }

  number(key: string): number {
    const value = this.fields[key];
    if (typeof value !== 'number' || !Number.isFinite(value)) return invalid(key);
    return value;
  }

  optionalNumber(key: string): number {
    const value = this.fields[key];
    if (value === undefined || value === null) return 0;
    if (typeof value !== 'number' || !Number.isFinite(value)) return invalid(key);
    return value;
  }

  setTrustedReference(key: string, value: unknown): void {
    this.fields[key] = requiredUuid(value, key);
  }

  get values(): ActionValues { return { ...this.fields }; }
}

export function parseActionInput(fields: readonly ResourceField[], value: unknown): ActionInput {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return invalid('Action input');
  const input = value as Record<string, unknown>;
  const allowed = new Set(['requestKey', ...fields.map(field => field.key)]);
  if (Object.keys(input).some(key => !allowed.has(key))) return invalid('Unknown action field');
  const requestKey = requiredUuid(input.requestKey, 'Request key').toLowerCase();
  const result: ActionValues = {};
  for (const field of fields) {
    const raw = input[field.key];
    if (!field.required && (raw === undefined || raw === null || raw === '')) { result[field.key] = null; continue; }
    if (field.reference) result[field.key] = requiredUuid(raw, field.en).toLowerCase();
    else if (field.type === 'number') {
      if ((typeof raw !== 'number' && typeof raw !== 'string') || !/^-?\d{1,13}(?:\.\d{1,6})?$/.test(String(raw))) return invalid(field.en);
      const number = Number(raw);
      if (!Number.isFinite(number) || number < (field.min ?? 0) || number > (field.max ?? 1_000_000_000_000)) return invalid(field.en);
      if (['amount', 'creditAmount', 'value', 'unitCost', 'deductions', 'statementBalance', 'taxAmount'].includes(field.key)
        && !/^-?\d+(?:\.\d{1,4})?$/.test(String(raw))) return invalid(`${field.en} precision`);
      result[field.key] = number;
    } else if (field.type === 'date') result[field.key] = actionDate(raw, field.en);
    else if (field.type === 'datetime-local') {
      const timestamp = actionText(raw, field.en);
      if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/.test(timestamp)
        || !Number.isFinite(Date.parse(timestamp))) return invalid(field.en);
      actionDate(timestamp.slice(0, 10), field.en);
      if (Number(timestamp.slice(11, 13)) > 23 || Number(timestamp.slice(14, 16)) > 59
        || (timestamp[16] === ':' && Number(timestamp.slice(17, 19)) > 59)) return invalid(field.en);
      result[field.key] = new Date(timestamp).toISOString();
    } else {
      const text = actionText(raw, field.en);
      if (field.options && !field.options.includes(text)) return invalid(field.en);
      result[field.key] = text;
    }
  }
  if (typeof result.from === 'string' && typeof result.to === 'string' && result.from > result.to) return invalid('Date range');
  // Stable ordering makes a retry independent of JSON property order.
  return new ActionInput(Object.fromEntries(Object.entries(result).sort(([left], [right]) => left.localeCompare(right))), requestKey);
}
