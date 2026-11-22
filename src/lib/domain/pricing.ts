import type { PoolClient } from 'pg';

export type PricingRuleInput = {
  ruleType: 'FIXED_PRICE' | 'PERCENT_DISCOUNT' | 'FIXED_DISCOUNT' | 'MARGIN';
  value: number;
  minimumMarginPercent?: number | null;
  roundingStep?:number;
};

export function applyPricingRule(basePrice: number, cost: number, rule?: PricingRuleInput): number {
  let price = basePrice;
  if (!rule) return Number(Math.max(0, price).toFixed(4));
  if (rule.ruleType === 'FIXED_PRICE') price = rule.value;
  if (rule.ruleType === 'PERCENT_DISCOUNT') price = basePrice * (1 - rule.value / 100);
  if (rule.ruleType === 'FIXED_DISCOUNT') price = basePrice - rule.value;
  if (rule.ruleType === 'MARGIN') price = cost * (1 + rule.value / 100);
  if (rule.minimumMarginPercent !== null && rule.minimumMarginPercent !== undefined) {
    price = Math.max(price, cost * (1 + rule.minimumMarginPercent / 100));
  }
  if(rule.roundingStep&&rule.roundingStep>0)price=Math.ceil((price-1e-9)/rule.roundingStep)*rule.roundingStep;
  return Number(Math.max(0, price).toFixed(4));
}

export async function calculatePrice(client: PoolClient, productId: string, unitId: string, branchId: string, customerGroup?: string | null) {
  const product = await client.query<{ category_id: string | null; tax_rate: string }>(
    'SELECT category_id, tax_rate FROM products WHERE id = $1 AND archived_at IS NULL', [productId]
  );
  if (!product.rows[0]) throw new Error('VALIDATION:Product does not exist or is archived.');
  const priceResult = await client.query<{ price: string; cost: string }>(`
    SELECT price, cost FROM product_prices
    WHERE product_id = $1 AND unit_id = $2 AND (branch_id = $3 OR branch_id IS NULL)
      AND effective_from <= now() AND (effective_to IS NULL OR effective_to > now())
    ORDER BY (branch_id IS NOT NULL) DESC, effective_from DESC LIMIT 1`, [productId, unitId, branchId]);
  if (!priceResult.rows[0]) throw new Error('VALIDATION:No active price is configured for this product and unit.');
  const row = priceResult.rows[0];
  const basePrice = Number(row.price);
  const cost = Number(row.cost);
  const ruleResult = await client.query<{ rule_type: string; value: string; minimum_margin_percent: string | null;rounding_step:string }>(`
    SELECT rule_type, value, minimum_margin_percent,rounding_step FROM pricing_rules
    WHERE active = true AND effective_from <= now() AND (effective_to IS NULL OR effective_to > now())
      AND (branch_id IS NULL OR branch_id = $1)
      AND (category_id IS NULL OR category_id = $2)
      AND (customer_group IS NULL OR customer_group = $3)
    ORDER BY priority DESC, effective_from DESC LIMIT 1`, [branchId, product.rows[0].category_id, customerGroup ?? null]);
  const rule = ruleResult.rows[0];
  const unitPrice = applyPricingRule(basePrice, cost, rule ? {
    ruleType: rule.rule_type as PricingRuleInput['ruleType'], value: Number(rule.value),
    minimumMarginPercent: rule.minimum_margin_percent === null ? null : Number(rule.minimum_margin_percent),roundingStep:Number(rule.rounding_step)
  } : undefined);
  return { unitPrice, taxRate: Number(product.rows[0].tax_rate), unitCost: cost };
}
