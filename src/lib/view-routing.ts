import { onlinePages } from '@/lib/online-config';

export const inventoryControlViews = [
  'inventory-control', 'inventory-control-batches', 'inventory-control-history', 'stock-balance',
  'main-store', 'main-balance', 'main-current', 'products-stock', 'branch-balances', 'branch-stock',
  'warehouse-stock-balance', 'stock-movement', 'main-movement', 'main-in', 'main-out', 'main-in-adjust',
  'main-out-sales', 'main-out-other', 'warehouse-add-qty', 'warehouse-waste', 'warehouse-waste-search',
  'stock-count', 'main-count-new',
];

export const navigationAliases: Record<string, string> = {
  'sales-returns': 'sales-return-new',
  'report-sales': 'report-daily',
  'report-finance': 'report-shifts',
  'report-online': 'report-online-orders',
  statements: 'statement-customer',
  'inventory-advanced': 'stock-balance',
};

export const workflowViews: Record<string, string[]> = {
  loyalty: ['crm', 'crm-loyalty', 'crm-points'],
  rewards: ['crm-rewards'],
  giftcards: ['crm-giftcards'],
  campaigns: ['crm-campaigns'],
  batches: ['inventory-batches'],
  'supplier-returns': ['purchase-returns', 'purchase-return-new'],
  settings: ['settings', 'settings-general', 'settings-system', 'settings-pos'],
  restaurant: [
    'restaurant', 'restaurant-pos', 'restaurant-order-new', 'restaurant-orders',
    'restaurant-takeaway', 'restaurant-delivery', 'restaurant-floor', 'restaurant-table-orders',
    'restaurant-kitchen', 'restaurant-kitchen-board',
  ],
  recipes: ['restaurant-recipes'],
  'kitchen-stages': ['restaurant-kitchen-rules'],
  'branch-sales': ['branch-sales-compare', 'branch-compare'],
  'cash-balances': ['branch-cash', 'finance-cash'],
  shifts: ['restaurant-shift'],
  'product-import': ['product-import', 'warehouse-excel'],
  labels: ['barcode', 'barcode-create', 'barcode-products', 'barcode-qty', 'barcode-templates', 'barcode-label', 'barcode-sheet'],
  backup: ['settings-backup'],
  'wallet-payments': ['wallet-payments', 'pos-wallets', 'finance-wallets'],
  'finance-summary': ['accounting', 'accounting-dashboard', 'accounting-reports', 'finance-center', 'finance-pnl'],
  account: ['profile', 'settings-account'],
  'low-stock': ['stock-low', 'inventory-reorder'],
  purchases: ['purchases', 'purchase-orders', 'purchase-new', 'purchase-pending', 'purchase-receive', 'receive-new', 'main-in-purchase'],
  products: [
    'products', 'products-list', 'product-add', 'product-list', 'product-archive', 'product-prices',
    'product-minstock', 'warehouse-products', 'warehouse-product-list', 'warehouse-product-add',
    'warehouse-prices', 'warehouse-min', 'warehouse-stock-min', 'restaurant-menu', 'restaurant-menu-items',
  ],
  transfers: [
    'transfers', 'transfer-new', 'transfer-branch', 'transfer-items', 'transfer-approval', 'transfer-approve',
    'transfer-rejected', 'transfer-transit', 'transfer-loaded', 'transfer-arrival', 'transfer-history',
  ],
  sales: ['sales', 'sales-invoices', 'sales-today', 'sales-search', 'pos-sales', 'pos-search'],
  users: ['users', 'settings-users'],
  notifications: ['notifications'],
};

export const actionViews: Record<string, string[]> = {
  'bank-reconcile': ['accounting-reconcile'],
  'payroll-pay': ['hr-payslips'],
  'stock-reserve': ['inventory-reservations'],
  'reservation-create': ['restaurant-reservations'],
  'hr-checkin': ['hr-checkin'],
  'hr-checkout': ['hr-checkout'],
  'leave-request': ['hr-leave-request'],
  'leave-decision': ['hr-leave-approvals'],
  'payroll-run': ['hr-payroll-run'],
  'payroll-approve': ['hr-payroll'],
  journal: ['accounting-journals'],
  expense: ['finance-expenses'],
  income: ['finance-income'],
  'customer-payment': ['pos-payments', 'sales-credit-pay', 'accounting-payments'],
  'supplier-payment': ['supplier-unpaid'],
  'supplier-invoice': ['purchase-invoices', 'accounting-vendor-bills'],
};

export const resourceViews: Record<string, string[]> = {
  'restaurant-modifiers': ['restaurant-modifiers'],
  'purchase-returns': ['purchase-return-history'],
  barcodes: ['warehouse-barcode'],
  'label-batches': ['barcode-history'],
  'stock-counts': ['main-count', 'main-count-review', 'warehouse-count-details'],
  applicants: ['hr-recruitment', 'hr-applicants'],
  interviews: ['hr-interviews'],
  goals: ['hr-performance', 'hr-goals'],
  reviews: ['hr-reviews'],
  contracts: ['hr-contracts'],
  branches: ['branches', 'branches-list', 'branch-new', 'settings-branches'],
  warehouses: ['warehouse-new', 'warehouse-balance-details'],
  categories: ['products-categories', 'category-main', 'category-sub', 'category-add', 'restaurant-categories'],
  units: ['products-units', 'unit-list', 'warehouse-units'],
  conversions: ['unit-convert'],
  suppliers: ['suppliers', 'supplier-add', 'supplier-list'],
  customers: ['contacts', 'customers', 'customer-add', 'customer-list', 'customer-groups'],
  accounts: ['accounting-coa'],
  analytical: ['accounting-analytic'],
  taxes: ['accounting-taxes'],
  banks: ['accounting-bank-cash'],
  assets: ['accounting-assets'],
  budgets: ['accounting-budgets'],
  employees: ['hr', 'hr-employees', 'hr-employee-list', 'hr-employee-add', 'hr-org'],
  attendance: ['hr-attendance', 'hr-attendance-log'],
  leave: ['hr-leave'],
  tables: ['restaurant-tables'],
  pricing: [
    'prices', 'price-lists', 'price-new', 'price-branches', 'price-offers', 'offer-new', 'offer-active',
    'price-rules', 'price-margin', 'price-round', 'product-discounts', 'warehouse-discounts',
  ],
  balances: ['branch-stock-compare', 'inventory-valuation'],
  receipts: ['receive-history'],
  'customer-invoices': ['accounting-customer-invoices', 'sales-credit', 'sales-credit-list', 'statement-customer'],
  'supplier-invoices': ['supplier-paid', 'supplier-statement', 'statement-supplier'],
  audit: ['audit', 'settings-audit'],
};

export function connectedView(id: string): { kind: 'resource' | 'workflow' | 'action'; view: string } | null {
  if (id === 'online' || onlinePages.some(page => page.id === id)) return { kind: 'workflow', view: 'online' };
  if (inventoryControlViews.includes(id)) return { kind: 'workflow', view: 'inventory-control' };
  for (const [view, ids] of Object.entries(actionViews)) if (ids.includes(id)) return { kind: 'action', view };
  for (const [view, ids] of Object.entries(workflowViews)) if (ids.includes(id)) return { kind: 'workflow', view };
  for (const [view, ids] of Object.entries(resourceViews)) if (ids.includes(id)) return { kind: 'resource', view };
  return null;
}

export const existingServerViews = [
  'dashboard', 'pos', 'pos-new', 'pos-returns', 'sales-return-new', 'sales-return-review',
  'shifts', 'shift-open', 'shift-current', 'shift-close', 'shift-history', 'shift-history2', 'open-shifts',
  'pos-shifts', 'pos-cash', 'shift-match', 'cash-in', 'cash-out', 'cash-review',
  'reports', 'report-daily', 'report-branch-sales', 'report-products', 'report-margin', 'report-payment-methods',
  'report-shifts', 'report-cash', 'report-cashier-drawer', 'report-cash-difference', 'report-returns',
  'report-online-orders', 'report-online-sales', 'report-online-returns', 'report-online-profit', 'report-online-import',
];
