'use client';

import type { LucideIcon } from "lucide-react";
import { onlinePages } from "@/lib/online-config";
import { Bell, Boxes, Calculator, DollarSign, FileBarChart, LayoutDashboard, Package, Printer, ReceiptText, Settings as SettingsIcon, ShoppingCart, Store, Tags, Truck, UserCog, Users, Wallet, Gift, Layers3, LifeBuoy } from "lucide-react";
import type { Node, Settings, Lang } from '@/features/retail/models';

export const menuItems: Node[] = [
    { id: 'dashboard', ar: 'الرئيسية', en: 'Dashboard', icon: LayoutDashboard },
    { id: 'pos', ar: 'قائمة الكاشير', en: 'POS', icon: Calculator, children: [
            { id: 'pos-sales', ar: 'المبيعات', en: 'Sales', children: [
                    { id: 'pos-new', ar: 'شاشة بيع جديدة', en: 'New Sale' }, { id: 'pos-search', ar: 'بحث عن فاتورة', en: 'Find Invoice' },
                    { id: 'pos-returns', ar: 'مرتجع بيع', en: 'Sales Return' }, { id: 'pos-payments', ar: 'التحصيلات', en: 'Collections' }, { id: 'pos-wallets', ar: 'فودافون كاش وإنستاباي', en: 'Wallets & InstaPay' }
                ] }
        ] },
    { id: 'restaurant', ar: 'نظام المطاعم والمطبخ', en: 'Restaurant & Kitchen', icon: ShoppingCart, badge: 9, children: [
            { id: 'restaurant-pos', ar: 'كاشير المطعم', en: 'Restaurant POS', children: [
                    { id: 'restaurant-order-new', ar: 'طلب جديد', en: 'New Order' }, { id: 'restaurant-orders', ar: 'الطلبات', en: 'Orders' },
                    { id: 'restaurant-takeaway', ar: 'تيك أواي', en: 'Takeaway' }, { id: 'restaurant-delivery', ar: 'دليفري', en: 'Delivery' }
                ] },
            { id: 'restaurant-tables', ar: 'الطاولات والصالات', en: 'Tables & Floor', children: [
                    { id: 'restaurant-floor', ar: 'خريطة الصالة', en: 'Floor Plan' }, { id: 'restaurant-table-orders', ar: 'طلبات الطاولات', en: 'Table Orders' }
                ] },
            { id: 'restaurant-menu', ar: 'قائمة الطعام', en: 'Menu', children: [
                    { id: 'restaurant-menu-items', ar: 'الأصناف', en: 'Menu Items' }, { id: 'restaurant-categories', ar: 'الأقسام', en: 'Menu Categories' },
                    { id: 'restaurant-modifiers', ar: 'الإضافات والاختيارات', en: 'Modifiers' }
                ] },
            { id: 'restaurant-kitchen', ar: 'المطبخ KDS', en: 'Kitchen KDS', children: [
                    { id: 'restaurant-kitchen-board', ar: 'شاشة المطبخ', en: 'Kitchen Board' }, { id: 'restaurant-kitchen-rules', ar: 'مراحل التحضير', en: 'Prep Stages' }
                ] },
            { id: 'restaurant-recipes', ar: 'الوصفات والتكلفة', en: 'Recipes & Costing' },
            { id: 'restaurant-reservations', ar: 'الحجوزات', en: 'Reservations' },
            { id: 'restaurant-shift', ar: 'وردية المطعم وإغلاق اليوم', en: 'Restaurant Shift & Day Close' }
        ] },
    { id: 'online', ar: 'إدارة الأونلاين', en: 'Online operations', icon: ShoppingCart, children: onlinePages.map(({ id, ar, en }) => ({ id, ar, en })) },
    { id: 'products', ar: 'المنتجات', en: 'Products', icon: Package, badge: 1248, children: [
            { id: 'products-list', ar: 'إدارة المنتجات', en: 'Product Management', children: [
                    { id: 'product-add', ar: 'إضافة منتج', en: 'Add Product' }, { id: 'product-list', ar: 'قائمة المنتجات', en: 'Product List' },
                    { id: 'product-import', ar: 'استيراد المنتجات', en: 'Import Products' }, { id: 'product-archive', ar: 'الأصناف المؤرشفة', en: 'Archived Items' }, { id: 'product-discounts', ar: 'خصومات المنتجات', en: 'Product Discounts' }, { id: 'product-prices', ar: 'تعديل أسعار المنتجات', en: 'Change Product Prices' }, { id: 'product-minstock', ar: 'تعديل الحد الأدنى للمخزون', en: 'Minimum Stock' }
                ] },
            { id: 'products-categories', ar: 'التصنيفات', en: 'Categories', children: [
                    { id: 'category-main', ar: 'التصنيفات الرئيسية', en: 'Main Categories' }, { id: 'category-sub', ar: 'التصنيفات الفرعية', en: 'Sub Categories' }, { id: 'category-add', ar: 'إضافة تصنيف', en: 'Add Category' }
                ] },
            { id: 'products-units', ar: 'الوحدات', en: 'Units', children: [{ id: 'unit-list', ar: 'قائمة الوحدات', en: 'Unit List' }, { id: 'unit-convert', ar: 'تحويل الوحدات', en: 'Unit Conversion' }] },
            { id: 'products-stock', ar: 'المخزون', en: 'Stock', children: [
                    { id: 'stock-balance', ar: 'أرصدة المنتجات', en: 'Stock Balance' }, { id: 'stock-low', ar: 'أصناف منخفضة', en: 'Low Stock' },
                    { id: 'stock-movement', ar: 'حركة صنف', en: 'Item Movement' }, { id: 'stock-count', ar: 'جرد الأصناف', en: 'Stock Count' }
                ] }
        ] },
    { id: 'prices', ar: 'قوائم الأسعار', en: 'Price Lists', icon: Tags, children: [
            { id: 'price-lists', ar: 'قوائم الأسعار', en: 'Price Lists', children: [{ id: 'price-new', ar: 'قائمة جديدة', en: 'New Price List' }, { id: 'price-branches', ar: 'ربط بالفروع', en: 'Assign Branches' }] },
            { id: 'price-offers', ar: 'الخصومات والعروض', en: 'Offers', children: [{ id: 'offer-new', ar: 'عرض جديد', en: 'New Offer' }, { id: 'offer-active', ar: 'العروض النشطة', en: 'Active Offers' }] },
            { id: 'price-rules', ar: 'قواعد التسعير', en: 'Pricing Rules', children: [{ id: 'price-margin', ar: 'هامش الربح', en: 'Profit Margin' }, { id: 'price-round', ar: 'تقريب الأسعار', en: 'Price Rounding' }] }
        ] },
    { id: 'barcode', ar: 'طباعة الباركود', en: 'Barcode Printing', icon: Printer, children: [
            { id: 'barcode-create', ar: 'إنشاء دفعة', en: 'Create Batch', children: [{ id: 'barcode-products', ar: 'اختيار المنتجات', en: 'Select Products' }, { id: 'barcode-qty', ar: 'تحديد الكميات', en: 'Set Quantities' }] },
            { id: 'barcode-templates', ar: 'قوالب الطباعة', en: 'Print Templates', children: [{ id: 'barcode-label', ar: 'ملصقات المنتجات', en: 'Product Labels' }, { id: 'barcode-sheet', ar: 'طباعة شيت', en: 'Sheet Print' }] },
            { id: 'barcode-history', ar: 'سجل الطباعة', en: 'Print History' }
        ] },
    { id: 'sales', ar: 'المبيعات والفواتير', en: 'Sales & Invoices', icon: ReceiptText, children: [
            { id: 'sales-invoices', ar: 'الفواتير', en: 'Invoices', children: [{ id: 'sales-today', ar: 'فواتير اليوم', en: "Today's Invoices" }, { id: 'sales-search', ar: 'بحث عن فاتورة', en: 'Find Invoice' }] },
            { id: 'sales-returns', ar: 'مرتجعات المبيعات', en: 'Sales Returns', children: [{ id: 'sales-return-new', ar: 'مرتجع جديد', en: 'New Return' }, { id: 'sales-return-review', ar: 'قيد المراجعة', en: 'Under Review' }] },
            { id: 'sales-credit', ar: 'البيع الآجل', en: 'Credit Sales', children: [{ id: 'sales-credit-list', ar: 'الفواتير الآجلة', en: 'Credit Invoices' }, { id: 'sales-credit-pay', ar: 'سداد المديونية', en: 'Debt Payment' }] }
        ] },
    { id: 'purchases', ar: 'المشتريات', en: 'Purchases', icon: ShoppingCart, badge: 6, children: [
            { id: 'purchase-orders', ar: 'أوامر الشراء', en: 'Purchase Orders', children: [{ id: 'purchase-new', ar: 'أمر شراء جديد', en: 'New Purchase Order' }, { id: 'purchase-pending', ar: 'قيد المراجعة', en: 'Pending Review' }] },
            { id: 'purchase-receive', ar: 'استلام المشتريات', en: 'Receiving', children: [{ id: 'receive-new', ar: 'استلام جديد', en: 'New Receipt' }, { id: 'receive-history', ar: 'سجل الاستلام', en: 'Receiving History' }] },
            { id: 'purchase-invoices', ar: 'فواتير الموردين', en: 'Supplier Invoices', children: [{ id: 'supplier-unpaid', ar: 'غير مسددة', en: 'Unpaid' }, { id: 'supplier-paid', ar: 'مسددة', en: 'Paid' }] },
            { id: 'purchase-returns', ar: 'مرتجعات المشتريات', en: 'Purchase Returns', children: [{ id: 'purchase-return-new', ar: 'مرتجع جديد', en: 'New Return' }, { id: 'purchase-return-history', ar: 'سجل المرتجعات', en: 'Return History' }] }
        ] },
    { id: 'main-store', ar: 'المخزن الرئيسي', en: 'Main Warehouse', icon: Boxes, children: [
            { id: 'inventory-control', ar: 'إدارة وتعديل المخزون', en: 'Inventory control' }, { id: 'inventory-control-batches', ar: 'تصحيح التشغيلات والصلاحية', en: 'Lots & expiry controls' }, { id: 'inventory-control-history', ar: 'سجل تعديلات المخزون', en: 'Stock adjustment history' },
            { id: 'warehouse-products', ar: 'المنتجات', en: 'Warehouse Products', children: [{ id: 'warehouse-product-list', ar: 'قائمة المنتجات', en: 'Product List' }, { id: 'warehouse-product-add', ar: 'إضافة منتج للمخزن', en: 'Add Warehouse Product' }, { id: 'warehouse-barcode', ar: 'بحث بالباركود', en: 'Barcode Lookup' }, { id: 'warehouse-excel', ar: 'إضافة من إكسل', en: 'Import from Excel' }, { id: 'warehouse-min', ar: 'تعديل الحد الأدنى', en: 'Minimum Stock' }, { id: 'warehouse-discounts', ar: 'خصومات المنتجات', en: 'Product Discounts' }, { id: 'warehouse-prices', ar: 'تعديل أسعار المنتجات', en: 'Product Prices' }, { id: 'warehouse-units', ar: 'إضافة الوحدات', en: 'Units' }] },
            { id: 'main-balance', ar: 'الرصيد والحركة', en: 'Balance & Movement', children: [{ id: 'main-current', ar: 'الرصيد الحالي', en: 'Current Balance' }, { id: 'main-movement', ar: 'حركة المخزون', en: 'Stock Movement' }, { id: 'warehouse-balance-details', ar: 'تفاصيل المخزن', en: 'Warehouse Details' }, { id: 'warehouse-stock-balance', ar: 'رصيد المخزون', en: 'Stock Balance' }] },
            { id: 'main-in', ar: 'الوارد', en: 'Inbound', children: [{ id: 'main-in-purchase', ar: 'وارد المشتريات', en: 'Purchase Inbound' }, { id: 'main-in-adjust', ar: 'تسوية وارد', en: 'Inbound Adjustment' }, { id: 'warehouse-add-qty', ar: 'إضافة كمية جديدة', en: 'Add New Quantity' }] },
            { id: 'main-out', ar: 'المنصرف', en: 'Outbound', children: [{ id: 'main-out-sales', ar: 'منصرف المبيعات', en: 'Sales Outbound' }, { id: 'main-out-other', ar: 'منصرفات أخرى', en: 'Other Outbound' }, { id: 'warehouse-waste', ar: 'إضافة هالك', en: 'Add Waste' }, { id: 'warehouse-waste-search', ar: 'بحث في الهالك', en: 'Search Waste' }] },
            { id: 'main-count', ar: 'الجرد', en: 'Stock Count', children: [{ id: 'main-count-new', ar: 'جرد جديد', en: 'New Count' }, { id: 'main-count-review', ar: 'مراجعة الجرد', en: 'Review Count' }, { id: 'warehouse-count-details', ar: 'تفاصيل جرد المخزن', en: 'Count Details' }] },
            { id: 'warehouse-stock-min', ar: 'الحد الأدنى', en: 'Minimum Level' }
        ] },
    { id: 'transfers', ar: 'أذونات التحويل', en: 'Transfers', icon: Truck, badge: 4, children: [
            { id: 'transfer-new', ar: 'إنشاء تحويل', en: 'Create Transfer', children: [{ id: 'transfer-branch', ar: 'تحويل بين الفروع', en: 'Branch Transfer' }, { id: 'transfer-items', ar: 'اختيار الأصناف', en: 'Select Items' }] },
            { id: 'transfer-approval', ar: 'قيد الاعتماد', en: 'Pending Approval', children: [{ id: 'transfer-approve', ar: 'اعتمادات المدير', en: 'Manager Approvals' }, { id: 'transfer-rejected', ar: 'مرفوضة', en: 'Rejected' }] },
            { id: 'transfer-transit', ar: 'قيد النقل', en: 'In Transit', children: [{ id: 'transfer-loaded', ar: 'تم التحميل', en: 'Loaded' }, { id: 'transfer-arrival', ar: 'بانتظار الاستلام', en: 'Awaiting Receipt' }] }, { id: 'transfer-history', ar: 'سجل التحويلات', en: 'Transfer History' }
        ] },
    { id: 'branches', ar: 'مخازن الفروع', en: 'Branches & Warehouses', icon: Store, children: [
            { id: 'branches-list', ar: 'الفروع والمخازن', en: 'Branches', children: [{ id: 'branch-new', ar: 'إضافة فرع', en: 'Add Branch' }, { id: 'warehouse-new', ar: 'إضافة مخزن', en: 'Add Warehouse' }] },
            { id: 'branch-balances', ar: 'أرصدة الفروع', en: 'Branch Balances', children: [{ id: 'branch-stock', ar: 'أرصدة المخزون', en: 'Branch Stock' }, { id: 'branch-cash', ar: 'أرصدة النقدية', en: 'Branch Cash' }] },
            { id: 'branch-compare', ar: 'مقارنة الفروع', en: 'Compare Branches', children: [{ id: 'branch-sales-compare', ar: 'مقارنة المبيعات', en: 'Sales Comparison' }, { id: 'branch-stock-compare', ar: 'مقارنة المخزون', en: 'Stock Comparison' }] }
        ] },
    { id: 'reports', ar: 'مركز التقارير', en: 'Reports Center', icon: FileBarChart, children: [
            { id: 'report-sales', ar: 'تقارير المبيعات', en: 'Sales Reports', children: [
                    { id: 'report-daily', ar: 'تقرير المبيعات اليومية', en: 'Daily Sales' }, { id: 'report-branch-sales', ar: 'مبيعات الفروع', en: 'Branch Sales' }, { id: 'report-products', ar: 'مبيعات المنتجات', en: 'Product Sales' }, { id: 'report-margin', ar: 'أرباح المبيعات', en: 'Sales Profit' }, { id: 'report-returns', ar: 'مرتجعات المبيعات', en: 'Sales Returns' }, { id: 'report-payment-methods', ar: 'طرق الدفع', en: 'Payment Methods' }
                ] },
            { id: 'report-finance', ar: 'تقارير المالية والكاشير', en: 'Finance & Cash Reports', children: [{ id: 'report-shifts', ar: 'تقارير الورديات', en: 'Shift Reports' }, { id: 'report-cash', ar: 'حركات النقدية', en: 'Cash Movements' }, { id: 'report-cashier-drawer', ar: 'تقرير خزينة الكاشير', en: 'Cashier Drawer' }, { id: 'report-cash-difference', ar: 'فروقات الخزينة', en: 'Cash Differences' }] },
            { id: 'report-online', ar: 'تقارير الأون لاين', en: 'Online Reports', children: [{ id: 'report-online-orders', ar: 'طلبات الأون لاين', en: 'Online Orders' }, { id: 'report-online-sales', ar: 'مبيعات الأون لاين', en: 'Online Sales' }, { id: 'report-online-returns', ar: 'مرتجعات الأون لاين', en: 'Online Returns' }, { id: 'report-online-profit', ar: 'أرباح الأون لاين', en: 'Online Profit' }, { id: 'report-online-import', ar: 'استيراد طلبات CSV', en: 'Import Online Orders CSV' }] }
        ] },
    { id: 'shifts', ar: 'الورديات والنقدية', en: 'Shifts & Cash', icon: Wallet },
    { id: 'contacts', ar: 'الموردون والعملاء', en: 'Suppliers & Customers', icon: Users, children: [
            { id: 'suppliers', ar: 'الموردون', en: 'Suppliers', children: [{ id: 'supplier-add', ar: 'إضافة مورد', en: 'Add Supplier' }, { id: 'supplier-list', ar: 'قائمة الموردين', en: 'Supplier List' }, { id: 'supplier-statement', ar: 'كشوف الموردين', en: 'Supplier Statements' }] },
            { id: 'customers', ar: 'العملاء', en: 'Customers', children: [{ id: 'customer-add', ar: 'إضافة عميل', en: 'Add Customer' }, { id: 'customer-list', ar: 'قائمة العملاء', en: 'Customer List' }, { id: 'customer-groups', ar: 'مجموعات العملاء', en: 'Customer Groups' }] },
            { id: 'statements', ar: 'كشوف الحساب', en: 'Statements', children: [{ id: 'statement-supplier', ar: 'كشف مورد', en: 'Supplier Statement' }, { id: 'statement-customer', ar: 'كشف عميل', en: 'Customer Statement' }] }
        ] },
    { id: 'crm', ar: 'الولاء والـ CRM', en: 'CRM & Loyalty', icon: Gift, children: [
            { id: 'crm-loyalty', ar: 'برنامج الولاء', en: 'Loyalty Program', children: [{ id: 'crm-points', ar: 'النقاط والمستويات', en: 'Points & Tiers' }, { id: 'crm-rewards', ar: 'المكافآت', en: 'Rewards' }] },
            { id: 'crm-giftcards', ar: 'بطاقات الهدايا', en: 'Gift Cards' },
            { id: 'crm-campaigns', ar: 'الحملات التسويقية', en: 'Marketing Campaigns' }
        ] },
    { id: 'accounting', ar: 'المحاسبة والحسابات', en: 'Accounting & Finance', icon: Calculator, children: [
            { id: 'accounting-dashboard', ar: 'لوحة المالية', en: 'Accounting Dashboard' },
            { id: 'accounting-coa', ar: 'دليل الحسابات', en: 'Chart of Accounts' },
            { id: 'accounting-journals', ar: 'قيود اليومية', en: 'Journal Entries' },
            { id: 'accounting-customer-invoices', ar: 'فواتير العملاء', en: 'Customer Invoices' },
            { id: 'accounting-vendor-bills', ar: 'فواتير الموردين', en: 'Vendor Bills' },
            { id: 'accounting-payments', ar: 'المدفوعات والتحصيلات', en: 'Payments & Collections' },
            { id: 'accounting-bank-cash', ar: 'البنوك والخزائن', en: 'Bank & Cash' },
            { id: 'wallet-payments', ar: 'تحويلات فودافون كاش وإنستاباي', en: 'Wallets & InstaPay' },
            { id: 'accounting-reconcile', ar: 'التسوية البنكية', en: 'Bank Reconciliation' },
            { id: 'accounting-taxes', ar: 'الضرائب', en: 'Taxes' },
            { id: 'accounting-assets', ar: 'الأصول الثابتة', en: 'Fixed Assets' },
            { id: 'accounting-budgets', ar: 'الموازنات', en: 'Budgets' },
            { id: 'accounting-analytic', ar: 'الحسابات التحليلية', en: 'Analytic Accounts' },
            { id: 'accounting-reports', ar: 'التقارير المالية', en: 'Financial Statements' }
        ] },
    { id: 'finance-center', ar: 'المالية والمصروفات', en: 'Finance', icon: DollarSign, children: [
            { id: 'finance-expenses', ar: 'المصروفات', en: 'Expenses' }, { id: 'finance-income', ar: 'الإيرادات الأخرى', en: 'Other Income' },
            { id: 'finance-cash', ar: 'حسابات النقدية', en: 'Cash Accounts' }, { id: 'finance-pnl', ar: 'الربح والخسارة', en: 'P&L' }
        ] },
    { id: 'inventory-advanced', ar: 'المخزون المتقدم', en: 'Advanced Inventory', icon: Layers3, children: [
            { id: 'inventory-batches', ar: 'التشغيلة والصلاحية', en: 'Batches & Expiry' }, { id: 'inventory-reservations', ar: 'الحجوزات', en: 'Reservations' },
            { id: 'inventory-reorder', ar: 'اقتراحات إعادة الطلب', en: 'Reorder Suggestions' }, { id: 'inventory-valuation', ar: 'تقييم المخزون', en: 'Inventory Valuation' }
        ] },
    { id: 'hr', ar: 'الموارد البشرية HR', en: 'Human Resources', icon: Users, badge: 12, children: [
            { id: 'hr-employees', ar: 'الموظفون', en: 'Employees', children: [
                    { id: 'hr-employee-list', ar: 'دليل الموظفين', en: 'Employee Directory' }, { id: 'hr-employee-add', ar: 'إضافة موظف', en: 'Add Employee' }, { id: 'hr-org', ar: 'الهيكل التنظيمي', en: 'Organization Chart' }
                ] },
            { id: 'hr-attendance', ar: 'الحضور والانصراف', en: 'Attendances', children: [
                    { id: 'hr-checkin', ar: 'تسجيل حضور', en: 'Check In' }, { id: 'hr-checkout', ar: 'تسجيل انصراف', en: 'Check Out' }, { id: 'hr-attendance-log', ar: 'سجل الحضور', en: 'Attendance Log' }
                ] },
            { id: 'hr-leave', ar: 'الإجازات', en: 'Time Off', children: [
                    { id: 'hr-leave-request', ar: 'طلب إجازة', en: 'Leave Request' }, { id: 'hr-leave-approvals', ar: 'اعتمادات الإجازات', en: 'Leave Approvals' }
                ] },
            { id: 'hr-payroll', ar: 'الرواتب', en: 'Payroll', children: [
                    { id: 'hr-payroll-run', ar: 'تشغيل الرواتب', en: 'Payroll Run' }, { id: 'hr-payslips', ar: 'قسائم الرواتب', en: 'Payslips' }
                ] },
            { id: 'hr-recruitment', ar: 'التوظيف', en: 'Recruitment', children: [
                    { id: 'hr-applicants', ar: 'المتقدمون', en: 'Applicants' }, { id: 'hr-interviews', ar: 'المقابلات', en: 'Interviews' }
                ] },
            { id: 'hr-performance', ar: 'التقييم والأهداف', en: 'Performance', children: [
                    { id: 'hr-goals', ar: 'الأهداف', en: 'Goals' }, { id: 'hr-reviews', ar: 'التقييمات', en: 'Reviews' }
                ] },
            { id: 'hr-contracts', ar: 'العقود والوثائق', en: 'Contracts & Documents' },
        ] },
    { id: 'notifications', ar: 'الإشعارات', en: 'Notifications', icon: Bell, badge: 8 },
    { id: 'settings', ar: 'الإعدادات', en: 'Settings', icon: SettingsIcon, children: [
            { id: 'backend', ar: 'لوحة تحكم الباك اند', en: 'Backend Dashboard' }, { id: 'settings-general', ar: 'إعدادات عامة', en: 'General Settings' }, { id: 'settings-system', ar: 'اختيار نوع النظام', en: 'System Mode' }, { id: 'settings-users', ar: 'المستخدمون والصلاحيات', en: 'Users & Permissions' },
            { id: 'settings-branches', ar: 'إعدادات الفروع', en: 'Branch Settings' }, { id: 'settings-pos', ar: 'إعدادات الكاشير', en: 'POS Settings' },
            { id: 'settings-backup', ar: 'النسخ الاحتياطي', en: 'Backup' }, { id: 'settings-account', ar: 'الحساب والأمان', en: 'Account & Security' }, { id: 'settings-audit', ar: 'سجل التعديلات', en: 'Audit Log' }
        ] },
    { id: 'support', ar: 'الدعم والشكاوى', en: 'Support & Complaints', icon: LifeBuoy }
];

export const navigationGroups: Array<{
    id: string;
    ar: string;
    en: string;
    icon: LucideIcon;
    items: string[];
}> = [
    { id: 'nav-sales', ar: 'البيع والمبيعات', en: 'Sales', icon: ShoppingCart, items: ['pos', 'restaurant', 'online', 'sales', 'shifts'] },
    { id: 'nav-inventory', ar: 'المنتجات والمخزون', en: 'Products & Inventory', icon: Package, items: ['products', 'prices', 'barcode', 'purchases', 'main-store', 'transfers', 'branches', 'inventory-advanced'] },
    { id: 'nav-customers', ar: 'العملاء والموردون', en: 'Customers & Suppliers', icon: Users, items: ['contacts', 'crm'] },
    { id: 'nav-finance', ar: 'المالية والحسابات', en: 'Finance & Accounting', icon: Calculator, items: ['accounting', 'finance-center'] },
    { id: 'nav-reports', ar: 'التقارير', en: 'Reports', icon: FileBarChart, items: ['reports'] },
    { id: 'nav-people', ar: 'الموظفون والموارد البشرية', en: 'People & HR', icon: UserCog, items: ['hr'] },
    { id: 'nav-admin', ar: 'الإدارة والدعم', en: 'Administration & Support', icon: SettingsIcon, items: ['notifications', 'settings', 'support'] },
];

export function groupNavigation(items: Node[]): Node[] {
    const byId = new Map(items.map(item => [item.id, item]));
    const groupedIds = new Set(navigationGroups.flatMap(group => group.items));
    const groups = navigationGroups.flatMap(group => {
        const children = group.items.map(id => byId.get(id)).filter((item): item is Node => !!item);
        return children.length ? [{ id: group.id, ar: group.ar, en: group.en, icon: group.icon, groupOnly: true, children }] : [];
    });
    return [...items.filter(item => !groupedIds.has(item.id) && item.id === 'dashboard'), ...groups, ...items.filter(item => !groupedIds.has(item.id) && item.id !== 'dashboard')];
}

export const menu = groupNavigation(menuItems);

export function tr(node: {
    ar: string;
    en: string;
}, lang: Lang) { return lang === 'ar' ? node.ar : node.en; }

export function flatten(nodes: Node[], trail: Node[] = []): Array<{
    id: string;
    node: Node;
    trail: Node[];
}> { return nodes.flatMap(n => [{ id: n.id, node: n, trail: [...trail, n] }, ...(n.children ? flatten(n.children, [...trail, n]) : [])]); }

export const flat = flatten(menu).filter(item => !item.node.groupOnly);
