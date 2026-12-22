import type { LucideIcon } from "lucide-react";
import type { DeviceDetails } from '@/lib/domain/device-details';
import { Settings as SettingsIcon } from "lucide-react";

export type Lang = "ar" | "en";

export type Node = {
    id: string;
    ar: string;
    en: string;
    icon?: LucideIcon;
    badge?: number;
    groupOnly?: boolean;
    children?: Node[];
};

export type User = {
    id: number;
    name: string;
    username: string;
    role: string;
    branch: string;
    active: boolean;
    permissions: string[];
    phone?: string;
    email?: string;
    pin?: string;
    provider?: string;
    avatar?: string;
};

export type ProductVariant = {
    id: string;
    color: string;
    size: string;
    sku: string;
    barcode: string;
    price: number;
    stock: number;
    active: boolean;
};

export type UOM = {
    id: string;
    ar: string;
    en: string;
    symbol: string;
    category: 'unit' | 'weight' | 'volume' | 'length' | 'area' | 'pack';
    ratio: number;
    reference: string;
    decimals: number;
    active: boolean;
};

export type Product = {
    id: number;
    sku: string;
    ar: string;
    en: string;
    category: string;
    branch: string;
    price: number;
    cost: number;
    stock: number;
    min: number;
    barcode?: string;
    unit?: string;
    serverUnitName?: string;
    taxRate?: number;
    purchaseUnit?: string;
    uomCategory?: UOM['category'];
    brand?: string;
    manufacturer?: string;
    origin?: string;
    sizeLabel?: string;
    packageQuantity?: number;
    netWeight?: number;
    grossWeight?: number;
    width?: number;
    height?: number;
    depth?: number;
    active?: boolean;
    colors?: string[];
    sizes?: string[];
    attributes?: Record<string, string>;
    variants?: ProductVariant[];
    bundleEnabled?: boolean;
    bundleRequiresDeviceScan?: boolean;
    bundleComponents?: Array<{
        productId: string;
        name: string;
        sku: string;
        quantity: number;
        unitName: string;
        requiresDeviceScan: boolean;
    }>;
    categoryName?: string;
    deviceDetails?: DeviceDetails;
};

export type CartItem = Omit<Product, "id"> & {
    id: string | number;
    qty: number;
    discount: number;
    saleUnit?: string;
    deviceScan?: string;
};

export type Settings = {
    logo?: string;
    faviconUrl?: string;
    hasCustomLogo?: boolean;
    hasCustomFavicon?: boolean;
    browserTitle?: string;
    brandTagline?: string;
    footerText?: string;
    brandThemeColor?: string;
    showLogoOnLogin?: boolean;
    showLogoOnReceipts?: boolean;
    showFooter?: boolean;
    allowSelfRegistration?: boolean;
    maxFailedLoginAttempts?: number;
    lockoutDurationMinutes?: number;
    sessionTimeoutHours?: number;
    taxNumber?: string;
    commercialRegister?: string;
    lowStockAlertThreshold?: number;
    enableAiAssistant?: boolean;
    announcementEnabled?: boolean;
    announcementTone?: 'info' | 'warning' | 'success';
    announcementText?: string;
    systemMode: 'retail' | 'restaurant' | 'hybrid';
    primaryColor: string;
    accentColor: string;
    sidebarColor: string;
    backgroundColor: string;
    cardColor: string;
    textColor: string;
    fontFamily: string;
    borderRadius: number;
    compactLayout: boolean;
    showAnimations: boolean;
    respectReducedMotion: boolean;
    fontScale: number;
    sidebarWidth: number;
    contentWidth: 'standard' | 'wide' | 'full';
    controlRadius: number;
    company: string;
    legalName: string;
    phone: string;
    email: string;
    address: string;
    tax: number;
    currency: string;
    invoicePrefix: string;
    receiptFooter: string;
    defaultBranch: string;
    dateFormat: string;
    language: Lang;
    allowNegativeStock: boolean;
    allowCredit: boolean;
    printAfterSale: boolean;
    autoBackup: boolean;
    barcodeAutoFocus: boolean;
    maxDiscount: number;
    receiptWidth: string;
    printer: string;
    customerRequired: boolean;
    holdSales: boolean;
    sound: boolean;
    compactPOS: boolean;
    notifyLowStock: boolean;
    requireApprovalVoid: boolean;
    requireApprovalDiscount: boolean;
};

export type ServerNotification = {
    id: string;
    severity: 'INFO' | 'WARNING' | 'CRITICAL' | string;
    title: string;
    body: string;
    entityType: string | null;
    entityId: string | null;
    readAt: string | null;
    createdAt: string;
};

export type ReportRow = Record<string, unknown>;

export type ReportBranch = {
    id: string;
    name: string;
};

export type ReturnLine = {
    identifiedDevice?: boolean;
    bundleSnapshot?: boolean;
    bundleComponents?: Array<{
        name: string;
        quantity: string | number;
    }>;
    saleItemId: string;
    name: string;
    code: string;
    quantity: number | string;
    unitPrice: number | string;
    lineTotal: number | string;
    unitId: string;
    returnedQuantity: number | string;
};

export type ReturnSale = {
    id: string;
    saleNumber: string;
    branch: string;
    channel: string;
    total: number | string;
    completedAt: string;
    items: ReturnLine[];
};

export type ReturnRecordItem = {
    id?: string;
    productName: string;
    code: string;
    quantity: number;
    amount: number;
    condition: string;
};

export type ReturnRecord = {
    id: string;
    returnNumber: string;
    saleId: string;
    saleNumber: string;
    branchId: string;
    branch: string;
    warehouseId: string;
    warehouse: string;
    status: 'DRAFT' | 'COMPLETED' | 'VOID';
    total: number;
    refundMethod: string;
    creditTotal: number;
    refundTotal: number;
    notes: string | null;
    createdAt: string;
    cashier: string;
    items: ReturnRecordItem[];
};

export type ServerActor = {
    id: string;
    username: string;
    displayName: string;
    branchId: string | null;
    permissions: string[];
};

export type ServerBootstrap = {
    actor: ServerActor;
    selectedBranchId?: string | null;
    appSettings?: Partial<Settings>;
    preferences?: {
        appearance?: Partial<Settings>;
        language?: Lang;
        theme?: 'light' | 'dark';
        heldSales?: CartItem[][];
    };
    coupons?: {
        id: string;
        name: string;
        amount: number;
    }[];
    customers?: {
        id: string;
        name: string;
    }[];
    branches: {
        id: string;
        code: string;
        name: string;
    }[];
    warehouses: {
        id: string;
        branchId: string;
        code: string;
        name: string;
    }[];
    units: {
        id: string;
        code: string;
        name: string;
        dimension: string;
        decimalPrecision: number;
    }[];
    catalogLoaded?: boolean;
    products: {
        id: string;
        sku: string;
        name: string;
        inventoryUnitId: string;
        salesUnitId: string;
        salesUnitCode: string;
        salesUnitName: string;
        taxRate: number;
        price: number;
        hasPrice: boolean;
        stock: number;
        barcodes?: string[];
        trackBatches?: boolean;
        bundleEnabled?: boolean;
        bundleComponents?: Array<{
            productId: string;
            name: string;
            sku: string;
            quantity: number;
            unitName: string;
            requiresDeviceScan: boolean;
        }>;
        categoryName?: string;
        deviceDetails?: DeviceDetails;
    }[];
    tables: {
        id: string;
        branchId: string;
        code: string;
        name: string;
        seats: number;
        status: string;
    }[];
    openShift: {
        id: string;
        cashRegisterId: string;
        status: string;
        branchId?: string;
        branchName?: string;
        registerName?: string;
    } | null;
    anyOpenShift?: {
        id: string;
        cashRegisterId: string;
        status: string;
        branchId: string;
        branchName: string;
        registerName: string;
    } | null;
};

export type OnlineImportOrder = {
    platform: string;
    externalOrderReference: string;
    branchId: string;
    warehouseId: string;
    paymentMethod: 'CASH' | 'CARD' | 'BANK' | 'WALLET';
    expectedTotal: number;
    notes?: string;
    items: Array<{
        productId: string;
        unitId: string;
        quantity: number;
    }>;
};

export type OnlineImportResult = {
    externalOrderReference: string;
    success: boolean;
    saleNumber?: string;
    total?: number;
    error?: string;
};
