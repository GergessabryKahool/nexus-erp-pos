import { requiredUuid } from '@/lib/server/http';
import { ValidationError } from '@/lib/server/errors';

export function inputObject(value: unknown, label = 'Input'): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new ValidationError(`${label} must be an object.`);
  return value as Record<string, unknown>;
}

export function strictFields(input: Record<string, unknown>, allowed: readonly string[]): void {
  if (Object.keys(input).some(key => !allowed.includes(key))) throw new ValidationError('Unknown input field.');
}

export function enumValue<const Values extends readonly string[]>(value: unknown, allowed: Values, label: string): Values[number] {
  if (typeof value !== 'string' || !allowed.includes(value)) throw new ValidationError(`${label} is invalid.`);
  return value;
}

export function optionalUuid(value: unknown, label: string): string | null {
  return value === undefined || value === null || value === '' ? null : requiredUuid(value, label);
}

export function boundedText(value: unknown, label: string, max: number, required = false): string | undefined {
  if (value === undefined || value === null) {
    if (required) throw new ValidationError(`${label} is required.`);
    return undefined;
  }
  if (typeof value !== 'string' || value.length > max || /\u0000/.test(value)) throw new ValidationError(`${label} is invalid.`);
  const text = value.trim();
  if (required && !text) throw new ValidationError(`${label} is required.`);
  return text || undefined;
}

export function finiteNumber(value: unknown, label: string, minimum = 0, maximum = Number.MAX_SAFE_INTEGER): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < minimum || value > maximum) throw new ValidationError(`${label} is outside the allowed range.`);
  return value;
}
