import { enumValue, finiteNumber, inputObject, strictFields } from '@/lib/domain/request-validation';
import { ValidationError } from '@/lib/server/errors';

const colors = ['primaryColor','accentColor','sidebarColor','backgroundColor','cardColor','textColor'] as const;
const toggles = ['compactLayout','showAnimations','respectReducedMotion'] as const;
const ranges: Record<string, readonly [number, number]> = { borderRadius:[0,40],fontScale:[70,140],sidebarWidth:[200,400],controlRadius:[0,30] };
export type UserPreferences = { appearance?: Record<string, string | number | boolean>; language?: 'ar' | 'en'; theme?: 'light' | 'dark'; heldSales?: Record<string, unknown>[][] };

function appearanceColor(value: unknown): string {
  if (typeof value !== 'string' || value.length > 80) throw new ValidationError('Invalid appearance color.');
  if (/^#[\da-f]{6}$/i.test(value)) return value;
  // The glass theme uses alpha channels. Accept only bounded numeric CSS colors,
  // never arbitrary CSS functions, URLs, variables or additional declarations.
  const match = /^(rgb|rgba)\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(?:\s*,\s*(0|1|0?\.\d{1,6}))?\s*\)$/i.exec(value);
  if (!match || match.slice(2, 5).some(channel => Number(channel) > 255)
    || (match[1].toLowerCase() === 'rgba') !== (match[5] !== undefined)) throw new ValidationError('Invalid appearance color.');
  return value;
}

export function parsePreferences(value: unknown): UserPreferences {
  const input = inputObject(value);
  strictFields(input, ['appearance','language','theme','heldSales']);
  if (Buffer.byteLength(JSON.stringify(input)) > 256_000) throw new ValidationError('Preferences are too large.');
  const result: UserPreferences = {};
  if (input.language !== undefined) result.language = enumValue(input.language, ['ar','en'], 'Language');
  if (input.theme !== undefined) result.theme = enumValue(input.theme, ['light','dark'], 'Theme');
  if (input.appearance !== undefined) {
    const appearance = inputObject(input.appearance, 'Appearance');
    const output: NonNullable<UserPreferences['appearance']> = {};
    for (const key of colors) if (appearance[key] !== undefined) {
      output[key] = appearanceColor(appearance[key]);
    }
    for (const key of toggles) if (appearance[key] !== undefined) {
      if (typeof appearance[key] !== 'boolean') throw new ValidationError('Invalid appearance toggle.');
      output[key] = appearance[key];
    }
    for (const [key, [minimum, maximum]] of Object.entries(ranges)) if (appearance[key] !== undefined) output[key] = finiteNumber(appearance[key], key, minimum, maximum);
    if (appearance.contentWidth !== undefined) output.contentWidth = enumValue(appearance.contentWidth, ['standard','wide','full'], 'Content width');
    if (appearance.fontFamily !== undefined) {
      if (typeof appearance.fontFamily !== 'string' || !/^[\p{L}\p{N} _-]{1,80}$/u.test(appearance.fontFamily)) throw new ValidationError('Invalid font family.');
      output.fontFamily = appearance.fontFamily;
    }
    result.appearance = output;
  }
  if (input.heldSales !== undefined) {
    if (!Array.isArray(input.heldSales) || input.heldSales.length > 50) throw new ValidationError('Held carts exceed the allowed limit.');
    result.heldSales = input.heldSales.map(value => {
      if (!Array.isArray(value) || value.length > 100) throw new ValidationError('Held carts exceed the allowed limit.');
      return value.map(value => {
        const item = inputObject(value, 'Held item');
        if (typeof item.sku !== 'string' || item.sku.length < 1 || item.sku.length > 120) throw new ValidationError('Held item SKU is invalid.');
        finiteNumber(item.qty, 'Held quantity', Number.MIN_VALUE);
        return item;
      });
    });
  }
  return result;
}
