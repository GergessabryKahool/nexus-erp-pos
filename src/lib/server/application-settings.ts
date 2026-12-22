import { query } from '@/lib/server/db';
import { memoryCache } from '@/lib/server/memory-cache';

export const APPLICATION_SETTING_DEFAULTS = {
  // Granular settings groups (existing contracts — keep keys stable)
  company: 'Nexus POS',
  legalName: '',
  phone: '',
  email: '',
  address: '',
  receiptFooter: 'شكرًا لزيارتكم',
  systemMode: 'hybrid',
  currency: 'EGP',
  allowCredit: true,
  customerRequired: false,
  maxDiscount: 100,
  printAfterSale: false,
  holdSales: true,
  barcodeAutoFocus: true,
  tax: 14,
  allowNegativeStock: false,

  // Admin-only: Branding & Visual Identity (system.admin)
  browserTitle: 'Nexus POS — Retail & Restaurant',
  brandTagline: 'نظام إدارة المبيعات والمخزون والمحاسبة والمطاعم',
  footerText: '',
  brandThemeColor: '#0284c7',
  showLogoOnLogin: true,
  showLogoOnReceipts: true,
  showFooter: true,

  // Admin-only: Security & Access Policies (system.admin)
  allowSelfRegistration: true,
  maxFailedLoginAttempts: 5,
  lockoutDurationMinutes: 15,
  sessionTimeoutHours: 8,

  // Admin-only: Advanced Operations, Tax IDs & Broadcasts (system.admin)
  taxNumber: '',
  commercialRegister: '',
  invoicePrefix: 'INV-',
  lowStockAlertThreshold: 5,
  enableAiAssistant: true,
  announcementEnabled: false,
  announcementTone: 'info',
  announcementText: '',
} as const;

export type ApplicationSettings = {
  -readonly [K in keyof typeof APPLICATION_SETTING_DEFAULTS]:
    typeof APPLICATION_SETTING_DEFAULTS[K] extends boolean ? boolean
      : typeof APPLICATION_SETTING_DEFAULTS[K] extends number ? number
        : string;
};

export const APPLICATION_SETTING_GROUPS = {
  identity: {
    permission: 'settings.identity',
    adminOnly: false,
    keys: ['company', 'legalName', 'phone', 'email', 'address'],
  },
  tax: {
    permission: 'settings.tax',
    adminOnly: false,
    keys: ['tax'],
  },
  sales: {
    permission: 'settings.sales',
    adminOnly: false,
    keys: ['maxDiscount', 'allowCredit', 'customerRequired'],
  },
  receipts: {
    permission: 'settings.receipts',
    adminOnly: false,
    keys: ['receiptFooter', 'printAfterSale'],
  },
  operations: {
    permission: 'settings.operations',
    adminOnly: false,
    keys: ['systemMode', 'holdSales', 'barcodeAutoFocus'],
  },
  inventory: {
    permission: 'settings.inventory',
    adminOnly: false,
    keys: ['allowNegativeStock'],
  },
  branding: {
    permission: 'system.admin',
    adminOnly: true,
    keys: [
      'browserTitle',
      'brandTagline',
      'footerText',
      'brandThemeColor',
      'showLogoOnLogin',
      'showLogoOnReceipts',
      'showFooter',
    ],
  },
  adminSecurity: {
    permission: 'system.admin',
    adminOnly: true,
    keys: [
      'allowSelfRegistration',
      'maxFailedLoginAttempts',
      'lockoutDurationMinutes',
      'sessionTimeoutHours',
    ],
  },
  adminOperations: {
    permission: 'system.admin',
    adminOnly: true,
    keys: [
      'taxNumber',
      'commercialRegister',
      'invoicePrefix',
      'lowStockAlertThreshold',
      'enableAiAssistant',
      'announcementEnabled',
      'announcementTone',
      'announcementText',
    ],
  },
} as const;

export type SettingGroupName = keyof typeof APPLICATION_SETTING_GROUPS;

export function validateApplicationSetting(key: string, value: unknown): void {
  const expected = APPLICATION_SETTING_DEFAULTS[key as keyof typeof APPLICATION_SETTING_DEFAULTS];
  if (expected === undefined) throw new Error(`VALIDATION:Unknown setting: ${key}`);
  if (typeof value !== typeof expected) throw new Error(`VALIDATION:Invalid setting: ${key}`);

  if (typeof value === 'string') {
    if (value.length > 1000) throw new Error('VALIDATION:Setting text is too long.');
    if (key === 'browserTitle' && value.length > 120) throw new Error('VALIDATION:Browser title must be 120 characters or fewer.');
    if (key === 'brandTagline' && value.length > 220) throw new Error('VALIDATION:Brand tagline must be 220 characters or fewer.');
    if (key === 'footerText' && value.length > 240) throw new Error('VALIDATION:Footer text must be 240 characters or fewer.');
    if (key === 'announcementText' && value.length > 300) throw new Error('VALIDATION:Announcement message must be 300 characters or fewer.');
    if (key === 'taxNumber' && value.length > 60) throw new Error('VALIDATION:Tax registration number is too long.');
    if (key === 'commercialRegister' && value.length > 60) throw new Error('VALIDATION:Commercial register number is too long.');
    if (key === 'invoicePrefix' && !/^[A-Za-z0-9_-]{0,16}$/u.test(value)) {
      throw new Error('VALIDATION:Invoice prefix must use up to 16 English letters, digits, hyphens, or underscores.');
    }
    if (key === 'brandThemeColor' && !/^#[0-9a-fA-F]{6}$/u.test(value)) {
      throw new Error('VALIDATION:Choose a valid hex theme color (e.g. #0284c7).');
    }
    if (key === 'systemMode' && !['retail', 'restaurant', 'hybrid'].includes(value)) {
      throw new Error('VALIDATION:Choose a supported system mode.');
    }
    if (key === 'announcementTone' && !['info', 'warning', 'success'].includes(value)) {
      throw new Error('VALIDATION:Choose a supported announcement tone.');
    }
    if (key === 'email' && value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(value)) {
      throw new Error('VALIDATION:Enter a valid email address.');
    }
  }

  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error(`VALIDATION:Invalid numeric setting: ${key}`);
    if ((key === 'tax' || key === 'maxDiscount') && (value < 0 || value > 100)) {
      throw new Error('VALIDATION:Percentages must be between 0 and 100.');
    }
    if (key === 'maxFailedLoginAttempts' && (!Number.isInteger(value) || value < 3 || value > 20)) {
      throw new Error('VALIDATION:Failed login threshold must be a whole number between 3 and 20.');
    }
    if (key === 'lockoutDurationMinutes' && (!Number.isInteger(value) || value < 5 || value > 120)) {
      throw new Error('VALIDATION:Lockout duration must be a whole number between 5 and 120 minutes.');
    }
    if (key === 'sessionTimeoutHours' && (!Number.isInteger(value) || value < 1 || value > 8)) {
      throw new Error('VALIDATION:Session timeout must be a whole number between 1 and 8 hours.');
    }
    if (key === 'lowStockAlertThreshold' && (value < 0 || value > 10_000)) {
      throw new Error('VALIDATION:Low stock threshold must be between 0 and 10,000.');
    }
  }
}

export async function getApplicationSettings(): Promise<ApplicationSettings> {
  return memoryCache.getOrSet('settings:application', async () => {
    const row = (await query<{ value: Record<string, unknown> }>(
      "SELECT value FROM settings WHERE key='application' AND branch_id IS NULL LIMIT 1",
    )).rows[0];
    return {
      ...APPLICATION_SETTING_DEFAULTS,
      ...(row?.value || {}),
    } as ApplicationSettings;
  }, 60_000, 'settings');
}

export async function getApplicationSettingsSafe(): Promise<ApplicationSettings> {
  try {
    return await getApplicationSettings();
  } catch {
    return { ...APPLICATION_SETTING_DEFAULTS };
  }
}
