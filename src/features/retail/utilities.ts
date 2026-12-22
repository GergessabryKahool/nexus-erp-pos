'use client';

import { Settings as SettingsIcon } from "lucide-react";
import type { UOM, Product, User, Settings } from '@/features/retail/models';
import { defaultAppearanceColors } from './appearance-presets';

export const defaultUOMs: UOM[] = [
    { id: 'pcs', ar: 'قطعة', en: 'Piece', symbol: 'pcs', category: 'unit', ratio: 1, reference: 'pcs', decimals: 0, active: true },
    { id: 'box', ar: 'كرتونة', en: 'Box', symbol: 'box', category: 'pack', ratio: 12, reference: 'pcs', decimals: 0, active: true },
    { id: 'pack6', ar: 'باك 6', en: 'Pack of 6', symbol: 'pk6', category: 'pack', ratio: 6, reference: 'pcs', decimals: 0, active: true },
    { id: 'kg', ar: 'كيلوجرام', en: 'Kilogram', symbol: 'kg', category: 'weight', ratio: 1, reference: 'kg', decimals: 3, active: true },
    { id: 'g', ar: 'جرام', en: 'Gram', symbol: 'g', category: 'weight', ratio: 0.001, reference: 'kg', decimals: 0, active: true },
    { id: 'lb', ar: 'رطل / ليبرا', en: 'Pound / lb', symbol: 'lb', category: 'weight', ratio: 0.45359237, reference: 'kg', decimals: 3, active: true },
    { id: 'oz', ar: 'أونصة', en: 'Ounce', symbol: 'oz', category: 'weight', ratio: 0.028349523125, reference: 'kg', decimals: 3, active: true },
    { id: 'l', ar: 'لتر', en: 'Liter', symbol: 'L', category: 'volume', ratio: 1, reference: 'l', decimals: 3, active: true },
    { id: 'ml', ar: 'ملليلتر', en: 'Milliliter', symbol: 'ml', category: 'volume', ratio: 0.001, reference: 'l', decimals: 0, active: true },
    { id: 'm', ar: 'متر', en: 'Meter', symbol: 'm', category: 'length', ratio: 1, reference: 'm', decimals: 3, active: true },
    { id: 'cm', ar: 'سنتيمتر', en: 'Centimeter', symbol: 'cm', category: 'length', ratio: 0.01, reference: 'm', decimals: 1, active: true },
    { id: 'mm', ar: 'ملليمتر', en: 'Millimeter', symbol: 'mm', category: 'length', ratio: 0.001, reference: 'm', decimals: 0, active: true },
    { id: 'm2', ar: 'متر مربع', en: 'Square meter', symbol: 'm²', category: 'area', ratio: 1, reference: 'm2', decimals: 3, active: true },
    { id: 'cm2', ar: 'سنتيمتر مربع', en: 'Square centimeter', symbol: 'cm²', category: 'area', ratio: 0.0001, reference: 'm2', decimals: 2, active: true },
    { id: 'roll', ar: 'رول', en: 'Roll', symbol: 'roll', category: 'pack', ratio: 1, reference: 'roll', decimals: 0, active: true },
    { id: 'dozen', ar: 'دستة', en: 'Dozen', symbol: 'dz', category: 'pack', ratio: 12, reference: 'pcs', decimals: 0, active: true },
    { id: 'pallet', ar: 'طبالي', en: 'Pallet', symbol: 'plt', category: 'pack', ratio: 60, reference: 'pcs', decimals: 0, active: true },
];

export function uomsFor(p?: Omit<Product, "id">) { const cat = p?.uomCategory || 'unit'; return defaultUOMs.filter(u => u.category === cat); }

export function unitPrice(p: Omit<Product, "id">, unitId?: string) { if (p.serverUnitName)
    return p.price; const u = uomsFor(p).find(x => x.id === (unitId || p.unit || 'pcs')); const base = uomsFor(p)[0]; if (!u || !base)
    return p.price; return p.price * (u.ratio / base.ratio); }

export const defaultBranches = ['كل الفروع', 'الفرع الرئيسي', 'مدينة نصر', 'الزمالك', 'مصر الجديدة', 'المعادي'];

export const seedUsers: User[] = [{ id: 1, name: '', username: '', role: '', branch: '', active: false, permissions: [] }];

export const defaultSettings: Settings = {
    logo: '', faviconUrl: '/icon.svg', hasCustomLogo: false, hasCustomFavicon: false,
    browserTitle: 'Nexus POS — Retail & Restaurant', brandTagline: 'نظام إدارة المبيعات والمخزون والمحاسبة والمطاعم',
    footerText: '', brandThemeColor: '#0284c7', showLogoOnLogin: true, showLogoOnReceipts: true, showFooter: true,
    allowSelfRegistration: true, maxFailedLoginAttempts: 5, lockoutDurationMinutes: 15, sessionTimeoutHours: 8,
    taxNumber: '', commercialRegister: '', lowStockAlertThreshold: 5, enableAiAssistant: true,
    announcementEnabled: false, announcementTone: 'info', announcementText: '',
    systemMode: 'hybrid', company: 'Nexus POS', legalName: 'Nexus Retail LLC', phone: '01000000000', email: 'admin@nexus.local', address: 'القاهرة - مصر', tax: 14, currency: 'EGP', invoicePrefix: 'INV-', receiptFooter: 'شكرًا لزيارتكم', defaultBranch: 'الفرع الرئيسي', dateFormat: 'DD/MM/YYYY', language: 'ar',
    ...defaultAppearanceColors.dark, fontFamily: 'Cairo', borderRadius: 26, compactLayout: false, showAnimations: true, respectReducedMotion: true,
    fontScale: 100, sidebarWidth: 290, contentWidth: 'wide', controlRadius: 11,
    allowNegativeStock: false, allowCredit: true, printAfterSale: true, autoBackup: false, barcodeAutoFocus: true, maxDiscount: 20, receiptWidth: '80mm', printer: 'POS-80 Thermal', customerRequired: false, holdSales: true, sound: true, compactPOS: false, notifyLowStock: true, requireApprovalVoid: true, requireApprovalDiscount: true
};

export function money(v: number) {
    const locale = typeof document !== 'undefined' && document.documentElement.lang === 'en' ? 'en-US' : 'ar-EG';
    return new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v);
}

export function readJSON<T>(key: string, fallback: T): T {
    try {
        const raw = localStorage.getItem(key);
        if (!raw) return fallback;
        let parsed: unknown;
        try {
            parsed = JSON.parse(raw);
        } catch {
            return (typeof fallback === 'string' ? raw : fallback) as T;
        }
        if (parsed === null || parsed === undefined) return fallback;
        if (Array.isArray(fallback)) return (Array.isArray(parsed) ? parsed : fallback) as T;
        if (typeof fallback === 'object' && fallback !== null) {
            return (typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : fallback) as T;
        }
        return (typeof parsed === typeof fallback ? parsed : fallback) as T;
    } catch {
        return fallback;
    }
}

export function writeJSON(key: string, value: unknown) { try {
    localStorage.setItem(key, JSON.stringify(value));
}
catch { } }

export function downloadText(filename: string, text: string, type = 'application/json') { const blob = new Blob([text], { type }); const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove(); window.setTimeout(() => URL.revokeObjectURL(url), 1000); }

export function brandDisplay(value: string) {
  if (!value || /^(zain|زين|zain\s*\/\s*زين|nexus|نيكسوس|nexus\s*\/\s*نيكسوس)$/i.test(value.trim())) return 'Nexus';
  return value.trim().split(/\s+/).filter(word => word && !/^test$/i.test(word)).join(' ') || 'Nexus';
}

export const notificationDestinations: Record<string, string> = {
    inventory: 'warehouse-stock-min',
    product: 'products',
    transfer: 'transfer-approval',
    purchase: 'purchase-pending',
    purchase_order: 'purchase-pending',
    sale: 'pos-sales',
    shift: 'shift-history',
    cash: 'shift-history',
    restaurant_order: 'restaurant-orders',
    online_order: 'online-dashboard',
    support_ticket: 'support'
};
