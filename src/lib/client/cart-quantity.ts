export function cartQuantityRules(decimalPrecision?: number, wholeBundle = false, identifiedDevice = false) {
  const precision = wholeBundle || identifiedDevice ? 0 : Number.isInteger(decimalPrecision) ? Math.max(0, Math.min(6, decimalPrecision!)) : 3;
  return { minimum: 10 ** -precision, step: 10 ** -precision, precision, maximum: identifiedDevice ? 1 : undefined };
}

export function clampCartQuantity(value: number, rules: ReturnType<typeof cartQuantityRules>) {
  const rounded = Number((Number.isFinite(value) ? value : rules.minimum).toFixed(rules.precision));
  return Math.min(rules.maximum ?? Infinity, Math.max(rules.minimum, rounded));
}
