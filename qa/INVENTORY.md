# Feature inventory

Navigation and public render checks have independent outcomes. An API marked IN PROGRESS had a 2xx response during the main Chrome audit. Other API cells lack matching traces in that audit. The separate API and SQL tests in TEST_MATRIX.md can cover additional calls. Control sites require independent evidence for all states.

## Next pages

| Route | Entry | Render |
| --- | --- | --- |
| /backend | src/app/backend/page.tsx | PASSED |
| /book | src/app/book/page.tsx | PASSED |
| /customer/login | src/app/customer/login/page.tsx | PASSED |
| /customer | src/app/customer/page.tsx | PASSED |
| /customer/receipt/[id] | src/app/customer/receipt/[id]/page.tsx | PASSED |
| /license | src/app/license/page.tsx | PASSED |
| /login | src/app/login/page.tsx | PASSED |
| /manage/customer-reviews | src/app/manage/customer-reviews/page.tsx | PASSED |
| /operations | src/app/operations/page.tsx | PASSED |
| / | src/app/page.tsx | PASSED |
| /register | src/app/register/page.tsx | PASSED |
| /reservation/[token] | src/app/reservation/[token]/page.tsx | PASSED |
| /reviews | src/app/reviews/page.tsx | PASSED |
| /sales-portal | src/app/sales-portal/page.tsx | PASSED |
| /track/[token] | src/app/track/[token]/page.tsx | PASSED |

## Menu destinations

| ID | Path | Target | Direct load | Click |
| --- | --- | --- | --- | --- |
| dashboard | الرئيسية | /?tab=dashboard | PASSED | PASSED |
| pos-new | قائمة الكاشير / المبيعات / شاشة بيع جديدة | /?tab=pos-new | PASSED | PASSED |
| pos-search | قائمة الكاشير / المبيعات / بحث عن فاتورة | /?tab=pos-search | PASSED | PASSED |
| pos-returns | قائمة الكاشير / المبيعات / مرتجع بيع | /?tab=pos-returns | PASSED | PASSED |
| pos-payments | قائمة الكاشير / المبيعات / التحصيلات | /?tab=pos-payments | PASSED | PASSED |
| pos-wallets | قائمة الكاشير / المبيعات / فودافون كاش وإنستاباي | /?tab=pos-wallets | PASSED | PASSED |
| restaurant-order-new | نظام المطاعم والمطبخ / كاشير المطعم / طلب جديد | /?tab=restaurant-order-new | PASSED | PASSED |
| restaurant-orders | نظام المطاعم والمطبخ / كاشير المطعم / الطلبات | /?tab=restaurant-orders | PASSED | PASSED |
| restaurant-takeaway | نظام المطاعم والمطبخ / كاشير المطعم / تيك أواي | /?tab=restaurant-takeaway | PASSED | PASSED |
| restaurant-delivery | نظام المطاعم والمطبخ / كاشير المطعم / دليفري | /?tab=restaurant-delivery | PASSED | PASSED |
| restaurant-floor | نظام المطاعم والمطبخ / الطاولات والصالات / خريطة الصالة | /?tab=restaurant-floor | PASSED | PASSED |
| restaurant-table-orders | نظام المطاعم والمطبخ / الطاولات والصالات / طلبات الطاولات | /?tab=restaurant-table-orders | PASSED | PASSED |
| restaurant-menu-items | نظام المطاعم والمطبخ / قائمة الطعام / الأصناف | /?tab=restaurant-menu-items | PASSED | PASSED |
| restaurant-categories | نظام المطاعم والمطبخ / قائمة الطعام / الأقسام | /?tab=restaurant-categories | PASSED | PASSED |
| restaurant-modifiers | نظام المطاعم والمطبخ / قائمة الطعام / الإضافات والاختيارات | /?tab=restaurant-modifiers | PASSED | PASSED |
| restaurant-kitchen-board | نظام المطاعم والمطبخ / المطبخ KDS / شاشة المطبخ | /?tab=restaurant-kitchen-board | PASSED | PASSED |
| restaurant-kitchen-rules | نظام المطاعم والمطبخ / المطبخ KDS / مراحل التحضير | /?tab=restaurant-kitchen-rules | PASSED | PASSED |
| restaurant-recipes | نظام المطاعم والمطبخ / الوصفات والتكلفة | /?tab=restaurant-recipes | PASSED | PASSED |
| restaurant-reservations | نظام المطاعم والمطبخ / الحجوزات | /?tab=restaurant-reservations | PASSED | PASSED |
| restaurant-shift | نظام المطاعم والمطبخ / وردية المطعم وإغلاق اليوم | /?tab=restaurant-shift | PASSED | PASSED |
| online-dashboard | إدارة الأونلاين / لوحة الأونلاين | /?tab=online-dashboard | PASSED | PASSED |
| online-new | إدارة الأونلاين / إنشاء طلب جديد | /?tab=online-new | PASSED | PASSED |
| online-import | إدارة الأونلاين / إضافة أوردرات Excel / CSV | /?tab=online-import | PASSED | PASSED |
| online-exchange | إدارة الأونلاين / إنشاء طلب استبدال | /?tab=online-exchange | PASSED | PASSED |
| online-pickup | إدارة الأونلاين / طلبات البيك أب | /?tab=online-pickup | PASSED | PASSED |
| online-confirmed | إدارة الأونلاين / طلبات مؤكدة | /?tab=online-confirmed | PASSED | PASSED |
| online-prepare | إدارة الأونلاين / تحضير منتجات الطلبات | /?tab=online-prepare | PASSED | PASSED |
| online-dispatch | إدارة الأونلاين / تسليم الطلبات للمندوب | /?tab=online-dispatch | PASSED | PASSED |
| online-barcode | إدارة الأونلاين / تسليم وتفعيل بالباركود | /?tab=online-barcode | PASSED | PASSED |
| online-unassign | إدارة الأونلاين / إلغاء تسليم المندوب | /?tab=online-unassign | PASSED | PASSED |
| online-print | إدارة الأونلاين / طباعة أوردرات المندوبين | /?tab=online-print | PASSED | PASSED |
| online-delivery | إدارة الأونلاين / طلبات قيد التوصيل | /?tab=online-delivery | PASSED | PASSED |
| online-couriers | إدارة الأونلاين / إدارة المندوبين | /?tab=online-couriers | PASSED | PASSED |
| online-advance | إدارة الأونلاين / دفعة مقدمة للمندوب | /?tab=online-advance | PASSED | PASSED |
| online-collect | إدارة الأونلاين / استلام نقدية من المندوب | /?tab=online-collect | PASSED | PASSED |
| online-settle | إدارة الأونلاين / تسويات وخصومات المندوبين | /?tab=online-settle | PASSED | PASSED |
| online-returns | إدارة الأونلاين / استلام المرتجعات من المندوب | /?tab=online-returns | PASSED | PASSED |
| online-returned | إدارة الأونلاين / مرتجعات تم استلامها | /?tab=online-returned | PASSED | PASSED |
| online-treasury | إدارة الأونلاين / تفاصيل الخزينة وعهد المندوبين | /?tab=online-treasury | PASSED | PASSED |
| online-stock | إدارة الأونلاين / مخزون الطلبات | /?tab=online-stock | PASSED | PASSED |
| product-add | المنتجات / إدارة المنتجات / إضافة منتج | /?tab=product-add | PASSED | PASSED |
| product-list | المنتجات / إدارة المنتجات / قائمة المنتجات | /?tab=product-list | PASSED | PASSED |
| product-import | المنتجات / إدارة المنتجات / استيراد المنتجات | /?tab=product-import | PASSED | PASSED |
| product-archive | المنتجات / إدارة المنتجات / الأصناف المؤرشفة | /?tab=product-archive | PASSED | PASSED |
| product-discounts | المنتجات / إدارة المنتجات / خصومات المنتجات | /?tab=product-discounts | PASSED | PASSED |
| product-prices | المنتجات / إدارة المنتجات / تعديل أسعار المنتجات | /?tab=product-prices | PASSED | PASSED |
| product-minstock | المنتجات / إدارة المنتجات / تعديل الحد الأدنى للمخزون | /?tab=product-minstock | PASSED | PASSED |
| category-main | المنتجات / التصنيفات / التصنيفات الرئيسية | /?tab=category-main | PASSED | PASSED |
| category-sub | المنتجات / التصنيفات / التصنيفات الفرعية | /?tab=category-sub | PASSED | PASSED |
| category-add | المنتجات / التصنيفات / إضافة تصنيف | /?tab=category-add | PASSED | PASSED |
| unit-list | المنتجات / الوحدات / قائمة الوحدات | /?tab=unit-list | PASSED | PASSED |
| unit-convert | المنتجات / الوحدات / تحويل الوحدات | /?tab=unit-convert | PASSED | PASSED |
| stock-balance | المنتجات / المخزون / أرصدة المنتجات | /?tab=stock-balance | PASSED | PASSED |
| stock-low | المنتجات / المخزون / أصناف منخفضة | /?tab=stock-low | PASSED | PASSED |
| stock-movement | المنتجات / المخزون / حركة صنف | /?tab=stock-movement | PASSED | PASSED |
| stock-count | المنتجات / المخزون / جرد الأصناف | /?tab=stock-count | PASSED | PASSED |
| price-new | قوائم الأسعار / قوائم الأسعار / قائمة جديدة | /?tab=price-new | PASSED | PASSED |
| price-branches | قوائم الأسعار / قوائم الأسعار / ربط بالفروع | /?tab=price-branches | PASSED | PASSED |
| offer-new | قوائم الأسعار / الخصومات والعروض / عرض جديد | /?tab=offer-new | PASSED | PASSED |
| offer-active | قوائم الأسعار / الخصومات والعروض / العروض النشطة | /?tab=offer-active | PASSED | PASSED |
| price-margin | قوائم الأسعار / قواعد التسعير / هامش الربح | /?tab=price-margin | PASSED | PASSED |
| price-round | قوائم الأسعار / قواعد التسعير / تقريب الأسعار | /?tab=price-round | PASSED | PASSED |
| barcode-products | طباعة الباركود / إنشاء دفعة / اختيار المنتجات | /?tab=barcode-products | PASSED | PASSED |
| barcode-qty | طباعة الباركود / إنشاء دفعة / تحديد الكميات | /?tab=barcode-qty | PASSED | PASSED |
| barcode-label | طباعة الباركود / قوالب الطباعة / ملصقات المنتجات | /?tab=barcode-label | PASSED | PASSED |
| barcode-sheet | طباعة الباركود / قوالب الطباعة / طباعة شيت | /?tab=barcode-sheet | PASSED | PASSED |
| barcode-history | طباعة الباركود / سجل الطباعة | /?tab=barcode-history | PASSED | PASSED |
| sales-today | المبيعات والفواتير / الفواتير / فواتير اليوم | /?tab=sales-today | PASSED | PASSED |
| sales-search | المبيعات والفواتير / الفواتير / بحث عن فاتورة | /?tab=sales-search | PASSED | PASSED |
| sales-return-new | المبيعات والفواتير / مرتجعات المبيعات / مرتجع جديد | /?tab=sales-return-new | PASSED | PASSED |
| sales-return-review | المبيعات والفواتير / مرتجعات المبيعات / قيد المراجعة | /?tab=sales-return-review | PASSED | PASSED |
| sales-credit-list | المبيعات والفواتير / البيع الآجل / الفواتير الآجلة | /?tab=sales-credit-list | PASSED | PASSED |
| sales-credit-pay | المبيعات والفواتير / البيع الآجل / سداد المديونية | /?tab=sales-credit-pay | PASSED | PASSED |
| purchase-new | المشتريات / أوامر الشراء / أمر شراء جديد | /?tab=purchase-new | PASSED | PASSED |
| purchase-pending | المشتريات / أوامر الشراء / قيد المراجعة | /?tab=purchase-pending | PASSED | PASSED |
| receive-new | المشتريات / استلام المشتريات / استلام جديد | /?tab=receive-new | PASSED | PASSED |
| receive-history | المشتريات / استلام المشتريات / سجل الاستلام | /?tab=receive-history | PASSED | PASSED |
| supplier-unpaid | المشتريات / فواتير الموردين / غير مسددة | /?tab=supplier-unpaid | PASSED | PASSED |
| supplier-paid | المشتريات / فواتير الموردين / مسددة | /?tab=supplier-paid | PASSED | PASSED |
| purchase-return-new | المشتريات / مرتجعات المشتريات / مرتجع جديد | /?tab=purchase-return-new | PASSED | PASSED |
| purchase-return-history | المشتريات / مرتجعات المشتريات / سجل المرتجعات | /?tab=purchase-return-history | PASSED | PASSED |
| inventory-control | المخزن الرئيسي / إدارة وتعديل المخزون | /?tab=inventory-control | PASSED | PASSED |
| inventory-control-batches | المخزن الرئيسي / تصحيح التشغيلات والصلاحية | /?tab=inventory-control-batches | PASSED | PASSED |
| inventory-control-history | المخزن الرئيسي / سجل تعديلات المخزون | /?tab=inventory-control-history | PASSED | PASSED |
| warehouse-product-list | المخزن الرئيسي / المنتجات / قائمة المنتجات | /?tab=warehouse-product-list | PASSED | PASSED |
| warehouse-product-add | المخزن الرئيسي / المنتجات / إضافة منتج للمخزن | /?tab=warehouse-product-add | PASSED | PASSED |
| warehouse-barcode | المخزن الرئيسي / المنتجات / بحث بالباركود | /?tab=warehouse-barcode | PASSED | PASSED |
| warehouse-excel | المخزن الرئيسي / المنتجات / إضافة من إكسل | /?tab=warehouse-excel | PASSED | PASSED |
| warehouse-min | المخزن الرئيسي / المنتجات / تعديل الحد الأدنى | /?tab=warehouse-min | PASSED | PASSED |
| warehouse-discounts | المخزن الرئيسي / المنتجات / خصومات المنتجات | /?tab=warehouse-discounts | PASSED | PASSED |
| warehouse-prices | المخزن الرئيسي / المنتجات / تعديل أسعار المنتجات | /?tab=warehouse-prices | PASSED | PASSED |
| warehouse-units | المخزن الرئيسي / المنتجات / إضافة الوحدات | /?tab=warehouse-units | PASSED | PASSED |
| main-current | المخزن الرئيسي / الرصيد والحركة / الرصيد الحالي | /?tab=main-current | PASSED | PASSED |
| main-movement | المخزن الرئيسي / الرصيد والحركة / حركة المخزون | /?tab=main-movement | PASSED | PASSED |
| warehouse-balance-details | المخزن الرئيسي / الرصيد والحركة / تفاصيل المخزن | /?tab=warehouse-balance-details | PASSED | PASSED |
| warehouse-stock-balance | المخزن الرئيسي / الرصيد والحركة / رصيد المخزون | /?tab=warehouse-stock-balance | PASSED | PASSED |
| main-in-purchase | المخزن الرئيسي / الوارد / وارد المشتريات | /?tab=main-in-purchase | PASSED | PASSED |
| main-in-adjust | المخزن الرئيسي / الوارد / تسوية وارد | /?tab=main-in-adjust | PASSED | PASSED |
| warehouse-add-qty | المخزن الرئيسي / الوارد / إضافة كمية جديدة | /?tab=warehouse-add-qty | PASSED | PASSED |
| main-out-sales | المخزن الرئيسي / المنصرف / منصرف المبيعات | /?tab=main-out-sales | PASSED | PASSED |
| main-out-other | المخزن الرئيسي / المنصرف / منصرفات أخرى | /?tab=main-out-other | PASSED | PASSED |
| warehouse-waste | المخزن الرئيسي / المنصرف / إضافة هالك | /?tab=warehouse-waste | PASSED | PASSED |
| warehouse-waste-search | المخزن الرئيسي / المنصرف / بحث في الهالك | /?tab=warehouse-waste-search | PASSED | PASSED |
| main-count-new | المخزن الرئيسي / الجرد / جرد جديد | /?tab=main-count-new | PASSED | PASSED |
| main-count-review | المخزن الرئيسي / الجرد / مراجعة الجرد | /?tab=main-count-review | PASSED | PASSED |
| warehouse-count-details | المخزن الرئيسي / الجرد / تفاصيل جرد المخزن | /?tab=warehouse-count-details | PASSED | PASSED |
| warehouse-stock-min | المخزن الرئيسي / الحد الأدنى | /?tab=warehouse-stock-min | PASSED | PASSED |
| transfer-branch | أذونات التحويل / إنشاء تحويل / تحويل بين الفروع | /?tab=transfer-branch | PASSED | PASSED |
| transfer-items | أذونات التحويل / إنشاء تحويل / اختيار الأصناف | /?tab=transfer-items | PASSED | PASSED |
| transfer-approve | أذونات التحويل / قيد الاعتماد / اعتمادات المدير | /?tab=transfer-approve | PASSED | PASSED |
| transfer-rejected | أذونات التحويل / قيد الاعتماد / مرفوضة | /?tab=transfer-rejected | PASSED | PASSED |
| transfer-loaded | أذونات التحويل / قيد النقل / تم التحميل | /?tab=transfer-loaded | PASSED | PASSED |
| transfer-arrival | أذونات التحويل / قيد النقل / بانتظار الاستلام | /?tab=transfer-arrival | PASSED | PASSED |
| transfer-history | أذونات التحويل / سجل التحويلات | /?tab=transfer-history | PASSED | PASSED |
| branch-new | مخازن الفروع / الفروع والمخازن / إضافة فرع | /?tab=branch-new | PASSED | PASSED |
| warehouse-new | مخازن الفروع / الفروع والمخازن / إضافة مخزن | /?tab=warehouse-new | PASSED | PASSED |
| branch-stock | مخازن الفروع / أرصدة الفروع / أرصدة المخزون | /?tab=branch-stock | PASSED | PASSED |
| branch-cash | مخازن الفروع / أرصدة الفروع / أرصدة النقدية | /?tab=branch-cash | PASSED | PASSED |
| branch-sales-compare | مخازن الفروع / مقارنة الفروع / مقارنة المبيعات | /?tab=branch-sales-compare | PASSED | PASSED |
| branch-stock-compare | مخازن الفروع / مقارنة الفروع / مقارنة المخزون | /?tab=branch-stock-compare | PASSED | PASSED |
| report-daily | مركز التقارير / تقارير المبيعات / تقرير المبيعات اليومية | /?tab=report-daily | PASSED | PASSED |
| report-branch-sales | مركز التقارير / تقارير المبيعات / مبيعات الفروع | /?tab=report-branch-sales | PASSED | PASSED |
| report-products | مركز التقارير / تقارير المبيعات / مبيعات المنتجات | /?tab=report-products | PASSED | PASSED |
| report-margin | مركز التقارير / تقارير المبيعات / أرباح المبيعات | /?tab=report-margin | PASSED | PASSED |
| report-returns | مركز التقارير / تقارير المبيعات / مرتجعات المبيعات | /?tab=report-returns | PASSED | PASSED |
| report-payment-methods | مركز التقارير / تقارير المبيعات / طرق الدفع | /?tab=report-payment-methods | PASSED | PASSED |
| report-shifts | مركز التقارير / تقارير المالية والكاشير / تقارير الورديات | /?tab=report-shifts | PASSED | PASSED |
| report-cash | مركز التقارير / تقارير المالية والكاشير / حركات النقدية | /?tab=report-cash | PASSED | PASSED |
| report-cashier-drawer | مركز التقارير / تقارير المالية والكاشير / تقرير خزينة الكاشير | /?tab=report-cashier-drawer | PASSED | PASSED |
| report-cash-difference | مركز التقارير / تقارير المالية والكاشير / فروقات الخزينة | /?tab=report-cash-difference | PASSED | PASSED |
| report-online-orders | مركز التقارير / تقارير الأون لاين / طلبات الأون لاين | /?tab=report-online-orders | PASSED | PASSED |
| report-online-sales | مركز التقارير / تقارير الأون لاين / مبيعات الأون لاين | /?tab=report-online-sales | PASSED | PASSED |
| report-online-returns | مركز التقارير / تقارير الأون لاين / مرتجعات الأون لاين | /?tab=report-online-returns | PASSED | PASSED |
| report-online-profit | مركز التقارير / تقارير الأون لاين / أرباح الأون لاين | /?tab=report-online-profit | PASSED | PASSED |
| report-online-import | مركز التقارير / تقارير الأون لاين / استيراد طلبات CSV | /?tab=report-online-import | PASSED | PASSED |
| shifts | الورديات والنقدية | /?tab=shifts | PASSED | PASSED |
| supplier-add | الموردون والعملاء / الموردون / إضافة مورد | /?tab=supplier-add | PASSED | PASSED |
| supplier-list | الموردون والعملاء / الموردون / قائمة الموردين | /?tab=supplier-list | PASSED | PASSED |
| supplier-statement | الموردون والعملاء / الموردون / كشوف الموردين | /?tab=supplier-statement | PASSED | PASSED |
| customer-add | الموردون والعملاء / العملاء / إضافة عميل | /?tab=customer-add | PASSED | PASSED |
| customer-list | الموردون والعملاء / العملاء / قائمة العملاء | /?tab=customer-list | PASSED | PASSED |
| customer-groups | الموردون والعملاء / العملاء / مجموعات العملاء | /?tab=customer-groups | PASSED | PASSED |
| statement-supplier | الموردون والعملاء / كشوف الحساب / كشف مورد | /?tab=statement-supplier | PASSED | PASSED |
| statement-customer | الموردون والعملاء / كشوف الحساب / كشف عميل | /?tab=statement-customer | PASSED | PASSED |
| crm-points | الولاء والـ CRM / برنامج الولاء / النقاط والمستويات | /?tab=crm-points | PASSED | PASSED |
| crm-rewards | الولاء والـ CRM / برنامج الولاء / المكافآت | /?tab=crm-rewards | PASSED | PASSED |
| crm-giftcards | الولاء والـ CRM / بطاقات الهدايا | /?tab=crm-giftcards | PASSED | PASSED |
| crm-campaigns | الولاء والـ CRM / الحملات التسويقية | /?tab=crm-campaigns | PASSED | PASSED |
| accounting-dashboard | المحاسبة والحسابات / لوحة المالية | /?tab=accounting-dashboard | PASSED | PASSED |
| accounting-coa | المحاسبة والحسابات / دليل الحسابات | /?tab=accounting-coa | PASSED | PASSED |
| accounting-journals | المحاسبة والحسابات / قيود اليومية | /?tab=accounting-journals | PASSED | PASSED |
| accounting-customer-invoices | المحاسبة والحسابات / فواتير العملاء | /?tab=accounting-customer-invoices | PASSED | PASSED |
| accounting-vendor-bills | المحاسبة والحسابات / فواتير الموردين | /?tab=accounting-vendor-bills | PASSED | PASSED |
| accounting-payments | المحاسبة والحسابات / المدفوعات والتحصيلات | /?tab=accounting-payments | PASSED | PASSED |
| accounting-bank-cash | المحاسبة والحسابات / البنوك والخزائن | /?tab=accounting-bank-cash | PASSED | PASSED |
| wallet-payments | المحاسبة والحسابات / تحويلات فودافون كاش وإنستاباي | /?tab=wallet-payments | PASSED | PASSED |
| accounting-reconcile | المحاسبة والحسابات / التسوية البنكية | /?tab=accounting-reconcile | PASSED | PASSED |
| accounting-taxes | المحاسبة والحسابات / الضرائب | /?tab=accounting-taxes | PASSED | PASSED |
| accounting-assets | المحاسبة والحسابات / الأصول الثابتة | /?tab=accounting-assets | PASSED | PASSED |
| accounting-budgets | المحاسبة والحسابات / الموازنات | /?tab=accounting-budgets | PASSED | PASSED |
| accounting-analytic | المحاسبة والحسابات / الحسابات التحليلية | /?tab=accounting-analytic | PASSED | PASSED |
| accounting-reports | المحاسبة والحسابات / التقارير المالية | /?tab=accounting-reports | PASSED | PASSED |
| finance-expenses | المالية والمصروفات / المصروفات | /?tab=finance-expenses | PASSED | PASSED |
| finance-income | المالية والمصروفات / الإيرادات الأخرى | /?tab=finance-income | PASSED | PASSED |
| finance-cash | المالية والمصروفات / حسابات النقدية | /?tab=finance-cash | PASSED | PASSED |
| finance-pnl | المالية والمصروفات / الربح والخسارة | /?tab=finance-pnl | PASSED | PASSED |
| inventory-batches | المخزون المتقدم / التشغيلة والصلاحية | /?tab=inventory-batches | PASSED | PASSED |
| inventory-reservations | المخزون المتقدم / الحجوزات | /?tab=inventory-reservations | PASSED | PASSED |
| inventory-reorder | المخزون المتقدم / اقتراحات إعادة الطلب | /?tab=inventory-reorder | PASSED | PASSED |
| inventory-valuation | المخزون المتقدم / تقييم المخزون | /?tab=inventory-valuation | PASSED | PASSED |
| hr-employee-list | الموارد البشرية HR / الموظفون / دليل الموظفين | /?tab=hr-employee-list | PASSED | PASSED |
| hr-employee-add | الموارد البشرية HR / الموظفون / إضافة موظف | /?tab=hr-employee-add | PASSED | PASSED |
| hr-org | الموارد البشرية HR / الموظفون / الهيكل التنظيمي | /?tab=hr-org | PASSED | PASSED |
| hr-checkin | الموارد البشرية HR / الحضور والانصراف / تسجيل حضور | /?tab=hr-checkin | PASSED | PASSED |
| hr-checkout | الموارد البشرية HR / الحضور والانصراف / تسجيل انصراف | /?tab=hr-checkout | PASSED | PASSED |
| hr-attendance-log | الموارد البشرية HR / الحضور والانصراف / سجل الحضور | /?tab=hr-attendance-log | PASSED | PASSED |
| hr-leave-request | الموارد البشرية HR / الإجازات / طلب إجازة | /?tab=hr-leave-request | PASSED | PASSED |
| hr-leave-approvals | الموارد البشرية HR / الإجازات / اعتمادات الإجازات | /?tab=hr-leave-approvals | PASSED | PASSED |
| hr-payroll-run | الموارد البشرية HR / الرواتب / تشغيل الرواتب | /?tab=hr-payroll-run | PASSED | PASSED |
| hr-payslips | الموارد البشرية HR / الرواتب / قسائم الرواتب | /?tab=hr-payslips | PASSED | PASSED |
| hr-applicants | الموارد البشرية HR / التوظيف / المتقدمون | /?tab=hr-applicants | PASSED | PASSED |
| hr-interviews | الموارد البشرية HR / التوظيف / المقابلات | /?tab=hr-interviews | PASSED | PASSED |
| hr-goals | الموارد البشرية HR / التقييم والأهداف / الأهداف | /?tab=hr-goals | PASSED | PASSED |
| hr-reviews | الموارد البشرية HR / التقييم والأهداف / التقييمات | /?tab=hr-reviews | PASSED | PASSED |
| hr-contracts | الموارد البشرية HR / العقود والوثائق | /?tab=hr-contracts | PASSED | PASSED |
| notifications | الإشعارات | /?tab=notifications | PASSED | PASSED |
| backend | الإعدادات / لوحة تحكم الباك اند | /backend | PASSED | PASSED |
| settings-general | الإعدادات / إعدادات عامة | /?tab=settings-general | PASSED | PASSED |
| settings-system | الإعدادات / اختيار نوع النظام | /?tab=settings-system | PASSED | PASSED |
| settings-users | الإعدادات / المستخدمون والصلاحيات | /?tab=settings-users | PASSED | PASSED |
| settings-branches | الإعدادات / إعدادات الفروع | /?tab=settings-branches | PASSED | PASSED |
| settings-pos | الإعدادات / إعدادات الكاشير | /?tab=settings-pos | PASSED | PASSED |
| settings-backup | الإعدادات / النسخ الاحتياطي | /?tab=settings-backup | PASSED | PASSED |
| settings-account | الإعدادات / الحساب والأمان | /?tab=settings-account | PASSED | PASSED |
| settings-audit | الإعدادات / سجل التعديلات | /?tab=settings-audit | PASSED | PASSED |
| support | الدعم والشكاوى | /?tab=support | PASSED | PASSED |

## HTTP handlers

| Verb | Route | Source | Main browser sample |
| --- | --- | --- | --- |
| GET | /api/account/avatar | src/app/api/account/avatar/route.ts#L8 | NOT TESTED |
| HEAD | /api/account/avatar | src/app/api/account/avatar/route.ts#L36 | NOT TESTED |
| POST | /api/account/avatar | src/app/api/account/avatar/route.ts#L46 | NOT TESTED |
| DELETE | /api/account/avatar | src/app/api/account/avatar/route.ts#L60 | NOT TESTED |
| GET | /api/account | src/app/api/account/route.ts#L16 | IN PROGRESS |
| PATCH | /api/account | src/app/api/account/route.ts#L173 | NOT TESTED |
| GET | /api/actions/[action] | src/app/api/actions/[action]/route.ts#L9 | IN PROGRESS |
| POST | /api/actions/[action] | src/app/api/actions/[action]/route.ts#L19 | NOT TESTED |
| GET | /api/admin/access | src/app/api/admin/access/route.ts#L34 | NOT TESTED |
| POST | /api/admin/access | src/app/api/admin/access/route.ts#L42 | NOT TESTED |
| POST | /api/admin/account-password | src/app/api/admin/account-password/route.ts#L14 | NOT TESTED |
| GET | /api/admin/backup | src/app/api/admin/backup/route.ts#L11 | IN PROGRESS |
| POST | /api/admin/backup | src/app/api/admin/backup/route.ts#L23 | NOT TESTED |
| GET | /api/admin/devices | src/app/api/admin/devices/route.ts#L25 | NOT TESTED |
| POST | /api/admin/devices | src/app/api/admin/devices/route.ts#L35 | NOT TESTED |
| POST | /api/admin/grants | src/app/api/admin/grants/route.ts#L28 | NOT TESTED |
| GET | /api/admin/license | src/app/api/admin/license/route.ts#L28 | NOT TESTED |
| POST | /api/admin/license | src/app/api/admin/license/route.ts#L38 | NOT TESTED |
| GET | /api/admin/overview | src/app/api/admin/overview/route.ts#L8 | NOT TESTED |
| GET | /api/assistant | src/app/api/assistant/route.ts#L14 | NOT TESTED |
| POST | /api/assistant | src/app/api/assistant/route.ts#L23 | NOT TESTED |
| POST | /api/auth/google | src/app/api/auth/google/route.ts#L12 | NOT TESTED |
| POST | /api/auth/login | src/app/api/auth/login/route.ts#L16 | IN PROGRESS |
| POST | /api/auth/logout | src/app/api/auth/logout/route.ts#L13 | NOT TESTED |
| POST | /api/auth/password-reset/confirm | src/app/api/auth/password-reset/confirm/route.ts#L12 | NOT TESTED |
| POST | /api/auth/password-reset/request | src/app/api/auth/password-reset/request/route.ts#L8 | NOT TESTED |
| POST | /api/auth/register | src/app/api/auth/register/route.ts#L12 | NOT TESTED |
| GET | /api/bootstrap | src/app/api/bootstrap/route.ts#L6 | IN PROGRESS |
| POST | /api/campaigns/[id]/dispatch | src/app/api/campaigns/[id]/dispatch/route.ts#L6 | NOT TESTED |
| POST | /api/checkout | src/app/api/checkout/route.ts#L9 | NOT TESTED |
| GET | /api/customer/account | src/app/api/customer/account/route.ts#L9 | IN PROGRESS |
| POST | /api/customer/account | src/app/api/customer/account/route.ts#L18 | IN PROGRESS |
| GET | /api/customer/auth | src/app/api/customer/auth/route.ts#L12 | IN PROGRESS |
| POST | /api/customer/auth | src/app/api/customer/auth/route.ts#L16 | NOT TESTED |
| GET | /api/customer/receipts/[id] | src/app/api/customer/receipts/[id]/route.ts#L7 | IN PROGRESS |
| GET | /api/customer/reviews | src/app/api/customer/reviews/route.ts#L7 | IN PROGRESS |
| PATCH | /api/customer/reviews | src/app/api/customer/reviews/route.ts#L28 | IN PROGRESS |
| GET | /api/dashboard | src/app/api/dashboard/route.ts#L7 | IN PROGRESS |
| POST | /api/device/status | src/app/api/device/status/route.ts#L9 | IN PROGRESS |
| GET | /api/finance/statements | src/app/api/finance/statements/route.ts#L46 | NOT TESTED |
| GET | /api/finance/summary | src/app/api/finance/summary/route.ts#L7 | IN PROGRESS |
| GET | /api/health | src/app/api/health/route.ts#L4 | NOT TESTED |
| GET | /api/inventory/balances | src/app/api/inventory/balances/route.ts#L7 | IN PROGRESS |
| GET | /api/inventory/movements | src/app/api/inventory/movements/route.ts#L11 | NOT TESTED |
| POST | /api/inventory/movements | src/app/api/inventory/movements/route.ts#L22 | NOT TESTED |
| GET | /api/inventory/workspace | src/app/api/inventory/workspace/route.ts#L6 | IN PROGRESS |
| POST | /api/inventory/workspace | src/app/api/inventory/workspace/route.ts#L7 | NOT TESTED |
| POST | /api/labels | src/app/api/labels/route.ts#L7 | NOT TESTED |
| GET | /api/license | src/app/api/license/route.ts#L19 | IN PROGRESS |
| POST | /api/license | src/app/api/license/route.ts#L25 | NOT TESTED |
| GET | /api/marketing/unsubscribe | src/app/api/marketing/unsubscribe/route.ts#L9 | NOT TESTED |
| POST | /api/marketing/unsubscribe | src/app/api/marketing/unsubscribe/route.ts#L10 | NOT TESTED |
| GET | /api/me | src/app/api/me/route.ts#L6 | IN PROGRESS |
| GET | /api/notifications | src/app/api/notifications/route.ts#L7 | IN PROGRESS |
| PATCH | /api/notifications | src/app/api/notifications/route.ts#L16 | NOT TESTED |
| GET | /api/online/[id] | src/app/api/online/[id]/route.ts#L9 | NOT TESTED |
| PATCH | /api/online/[id] | src/app/api/online/[id]/route.ts#L13 | NOT TESTED |
| POST | /api/online/[id] | src/app/api/online/[id]/route.ts#L16 | NOT TESTED |
| GET | /api/online/couriers | src/app/api/online/couriers/route.ts#L8 | NOT TESTED |
| POST | /api/online/couriers | src/app/api/online/couriers/route.ts#L26 | NOT TESTED |
| POST | /api/online/finance | src/app/api/online/finance/route.ts#L6 | NOT TESTED |
| POST | /api/online/import | src/app/api/online/import/route.ts#L9 | NOT TESTED |
| GET | /api/online | src/app/api/online/route.ts#L8 | IN PROGRESS |
| POST | /api/online | src/app/api/online/route.ts#L12 | NOT TESTED |
| GET | /api/operations/photos/[id] | src/app/api/operations/photos/[id]/route.ts#L5 | NOT TESTED |
| GET | /api/operations | src/app/api/operations/route.ts#L6 | NOT TESTED |
| POST | /api/operations | src/app/api/operations/route.ts#L7 | NOT TESTED |
| POST | /api/payments/wallet-webhook | src/app/api/payments/wallet-webhook/route.ts#L9 | NOT TESTED |
| GET | /api/payments/wallet | src/app/api/payments/wallet/route.ts#L8 | IN PROGRESS |
| POST | /api/payments/wallet | src/app/api/payments/wallet/route.ts#L15 | NOT TESTED |
| PATCH | /api/payments/wallet | src/app/api/payments/wallet/route.ts#L25 | NOT TESTED |
| POST | /api/payments/wallet/sms | src/app/api/payments/wallet/sms/route.ts#L8 | NOT TESTED |
| GET | /api/preferences | src/app/api/preferences/route.ts#L7 | NOT TESTED |
| PATCH | /api/preferences | src/app/api/preferences/route.ts#L14 | IN PROGRESS |
| GET | /api/products/[id]/image | src/app/api/products/[id]/image/route.ts#L8 | NOT TESTED |
| GET | /api/products/[id]/lifecycle | src/app/api/products/[id]/lifecycle/route.ts#L9 | NOT TESTED |
| POST | /api/products/[id]/lifecycle | src/app/api/products/[id]/lifecycle/route.ts#L16 | NOT TESTED |
| POST | /api/products/import | src/app/api/products/import/route.ts#L11 | NOT TESTED |
| GET | /api/products | src/app/api/products/route.ts#L9 | IN PROGRESS |
| POST | /api/products | src/app/api/products/route.ts#L81 | NOT TESTED |
| PATCH | /api/products | src/app/api/products/route.ts#L82 | NOT TESTED |
| DELETE | /api/products | src/app/api/products/route.ts#L84 | NOT TESTED |
| GET | /api/public/orders/[token] | src/app/api/public/orders/[token]/route.ts#L8 | NOT TESTED |
| GET | /api/public/reservations/[token] | src/app/api/public/reservations/[token]/route.ts#L8 | IN PROGRESS |
| DELETE | /api/public/reservations/[token] | src/app/api/public/reservations/[token]/route.ts#L21 | IN PROGRESS |
| GET | /api/public/reservations | src/app/api/public/reservations/route.ts#L8 | IN PROGRESS |
| POST | /api/public/reservations | src/app/api/public/reservations/route.ts#L15 | IN PROGRESS |
| GET | /api/public/reviews | src/app/api/public/reviews/route.ts#L7 | IN PROGRESS |
| GET | /api/purchases/orders | src/app/api/purchases/orders/route.ts#L12 | IN PROGRESS |
| POST | /api/purchases/orders | src/app/api/purchases/orders/route.ts#L23 | NOT TESTED |
| PATCH | /api/purchases/orders | src/app/api/purchases/orders/route.ts#L54 | NOT TESTED |
| GET | /api/purchases/receipts | src/app/api/purchases/receipts/route.ts#L9 | NOT TESTED |
| POST | /api/purchases/receipts | src/app/api/purchases/receipts/route.ts#L42 | NOT TESTED |
| GET | /api/realtime/events | src/app/api/realtime/events/route.ts#L22 | IN PROGRESS |
| GET | /api/reports/operations | src/app/api/reports/operations/route.ts#L25 | IN PROGRESS |
| GET | /api/reports/sales | src/app/api/reports/sales/route.ts#L8 | NOT TESTED |
| GET | /api/resources/[resource] | src/app/api/resources/[resource]/route.ts#L18 | IN PROGRESS |
| POST | /api/resources/[resource] | src/app/api/resources/[resource]/route.ts#L177 | IN PROGRESS |
| PATCH | /api/resources/[resource] | src/app/api/resources/[resource]/route.ts#L178 | IN PROGRESS |
| GET | /api/restaurant/modifiers | src/app/api/restaurant/modifiers/route.ts#L5 | IN PROGRESS |
| POST | /api/restaurant/orders/[id]/settle | src/app/api/restaurant/orders/[id]/settle/route.ts#L6 | NOT TESTED |
| POST | /api/restaurant/orders/[id]/status | src/app/api/restaurant/orders/[id]/status/route.ts#L9 | NOT TESTED |
| GET | /api/restaurant/orders | src/app/api/restaurant/orders/route.ts#L11 | IN PROGRESS |
| POST | /api/restaurant/orders | src/app/api/restaurant/orders/route.ts#L36 | NOT TESTED |
| GET | /api/restaurant/stages | src/app/api/restaurant/stages/route.ts#L5 | IN PROGRESS |
| POST | /api/restaurant/tables/[id]/status | src/app/api/restaurant/tables/[id]/status/route.ts#L8 | NOT TESTED |
| GET | /api/returns | src/app/api/returns/route.ts#L9 | IN PROGRESS |
| POST | /api/returns | src/app/api/returns/route.ts#L98 | NOT TESTED |
| PATCH | /api/returns | src/app/api/returns/route.ts#L108 | NOT TESTED |
| GET | /api/sales-portal/locations | src/app/api/sales-portal/locations/route.ts#L6 | NOT TESTED |
| GET | /api/sales-portal | src/app/api/sales-portal/route.ts#L5 | NOT TESTED |
| POST | /api/sales-portal | src/app/api/sales-portal/route.ts#L6 | NOT TESTED |
| GET | /api/sales-portal/shipping | src/app/api/sales-portal/shipping/route.ts#L7 | NOT TESTED |
| GET | /api/sales/[id] | src/app/api/sales/[id]/route.ts#L6 | IN PROGRESS |
| POST | /api/sales/import | src/app/api/sales/import/route.ts#L59 | NOT TESTED |
| GET | /api/sales | src/app/api/sales/route.ts#L11 | IN PROGRESS |
| POST | /api/sales | src/app/api/sales/route.ts#L25 | IN PROGRESS |
| GET | /api/settings/application | src/app/api/settings/application/route.ts#L32 | IN PROGRESS |
| PUT | /api/settings/application | src/app/api/settings/application/route.ts#L71 | NOT TESTED |
| GET | /api/shifts/[id]/report | src/app/api/shifts/[id]/report/route.ts#L6 | NOT TESTED |
| GET | /api/shifts/active | src/app/api/shifts/active/route.ts#L6 | IN PROGRESS |
| GET | /api/shifts | src/app/api/shifts/route.ts#L13 | IN PROGRESS |
| POST | /api/shifts | src/app/api/shifts/route.ts#L46 | IN PROGRESS |
| GET | /api/shipping/turbo | src/app/api/shipping/turbo/route.ts#L15 | NOT TESTED |
| POST | /api/shipping/turbo | src/app/api/shipping/turbo/route.ts#L30 | NOT TESTED |
| GET | /api/shipping/turbo/settings | src/app/api/shipping/turbo/settings/route.ts#L7 | NOT TESTED |
| POST | /api/shipping/turbo/settings | src/app/api/shipping/turbo/settings/route.ts#L46 | NOT TESTED |
| POST | /api/shipping/turbo/webhook | src/app/api/shipping/turbo/webhook/route.ts#L5 | NOT TESTED |
| GET | /api/support/[id]/attachments/[attachmentId] | src/app/api/support/[id]/attachments/[attachmentId]/route.ts#L10 | NOT TESTED |
| GET | /api/support/[id] | src/app/api/support/[id]/route.ts#L25 | NOT TESTED |
| POST | /api/support/[id] | src/app/api/support/[id]/route.ts#L48 | NOT TESTED |
| PATCH | /api/support/[id] | src/app/api/support/[id]/route.ts#L123 | NOT TESTED |
| GET | /api/support | src/app/api/support/route.ts#L14 | IN PROGRESS |
| POST | /api/support | src/app/api/support/route.ts#L71 | NOT TESTED |
| GET | /api/system/status | src/app/api/system/status/route.ts#L16 | IN PROGRESS |
| POST | /api/system/status | src/app/api/system/status/route.ts#L46 | NOT TESTED |
| POST | /api/transfers/[id]/status | src/app/api/transfers/[id]/status/route.ts#L13 | NOT TESTED |
| GET | /api/transfers | src/app/api/transfers/route.ts#L9 | IN PROGRESS |
| POST | /api/transfers | src/app/api/transfers/route.ts#L33 | NOT TESTED |
| PATCH | /api/users/[id] | src/app/api/users/[id]/route.ts#L11 | NOT TESTED |
| GET | /api/users | src/app/api/users/route.ts#L17 | IN PROGRESS |
| POST | /api/users | src/app/api/users/route.ts#L40 | NOT TESTED |

## Workflow dispatch

| Workspace | Tab IDs | All outcomes |
| --- | --- | --- |
| loyalty | crm, crm-loyalty, crm-points | NOT TESTED |
| rewards | crm-rewards | NOT TESTED |
| giftcards | crm-giftcards | NOT TESTED |
| campaigns | crm-campaigns | NOT TESTED |
| batches | inventory-batches | NOT TESTED |
| supplier-returns | purchase-returns, purchase-return-new | NOT TESTED |
| settings | settings, settings-general, settings-system, settings-pos | NOT TESTED |
| restaurant | restaurant, restaurant-pos, restaurant-order-new, restaurant-orders, restaurant-takeaway, restaurant-delivery, restaurant-floor, restaurant-table-orders, restaurant-kitchen, restaurant-kitchen-board | NOT TESTED |
| recipes | restaurant-recipes | NOT TESTED |
| kitchen-stages | restaurant-kitchen-rules | NOT TESTED |
| branch-sales | branch-sales-compare, branch-compare | NOT TESTED |
| cash-balances | branch-cash, finance-cash | NOT TESTED |
| shifts | restaurant-shift | NOT TESTED |
| product-import | product-import, warehouse-excel | NOT TESTED |
| labels | barcode, barcode-create, barcode-products, barcode-qty, barcode-templates, barcode-label, barcode-sheet | NOT TESTED |
| backup | settings-backup | NOT TESTED |
| wallet-payments | wallet-payments, pos-wallets, finance-wallets | NOT TESTED |
| finance-summary | accounting, accounting-dashboard, accounting-reports, finance-center, finance-pnl | NOT TESTED |
| account | profile, settings-account | NOT TESTED |
| low-stock | stock-low, inventory-reorder | NOT TESTED |
| purchases | purchases, purchase-orders, purchase-new, purchase-pending, purchase-receive, receive-new, main-in-purchase | NOT TESTED |
| products | products, products-list, product-add, product-list, product-archive, product-prices, product-minstock, warehouse-products, warehouse-product-list, warehouse-product-add, warehouse-prices, warehouse-min, warehouse-stock-min, restaurant-menu, restaurant-menu-items | NOT TESTED |
| transfers | transfers, transfer-new, transfer-branch, transfer-items, transfer-approval, transfer-approve, transfer-rejected, transfer-transit, transfer-loaded, transfer-arrival, transfer-history | NOT TESTED |
| sales | sales, sales-invoices, sales-today, sales-search, pos-sales, pos-search | NOT TESTED |
| users | users, settings-users | NOT TESTED |
| notifications | notifications | NOT TESTED |

## Resource policies

| Resource | Table | Read | Write | Read and denial | Write | Scope SQL |
| --- | --- | --- | --- | --- | --- | --- |
| purchase-returns | purchase_returns | purchases.view | — | PASSED | NOT APPLICABLE | PASSED |
| supplier-credits | supplier_credit_notes | purchases.view | — | PASSED | NOT APPLICABLE | PASSED |
| bank-reconciliations | bank_reconciliations | accounting.view | — | PASSED | NOT APPLICABLE | PASSED |
| loyalty-programs | loyalty_programs | customers.view | customers.manage | PASSED | PASSED | PASSED |
| loyalty-accounts | loyalty_accounts | customers.view | — | PASSED | NOT APPLICABLE | PASSED |
| loyalty-movements | loyalty_movements | customers.view | — | PASSED | NOT APPLICABLE | PASSED |
| loyalty-rewards | loyalty_rewards | customers.view | customers.manage | PASSED | PASSED | PASSED |
| reward-coupons | reward_coupons | customers.view | — | PASSED | NOT APPLICABLE | PASSED |
| gift-cards | gift_cards | customers.view | — | PASSED | NOT APPLICABLE | PASSED |
| campaigns | marketing_campaigns | customers.view | customers.manage | PASSED | PASSED | PASSED |
| campaign-messages | campaign_messages | customers.view | — | PASSED | NOT APPLICABLE | PASSED |
| restaurant-modifiers | restaurant_modifiers | restaurant.recipes | restaurant.recipes | PASSED | PASSED | PASSED |
| inventory-batches | inventory_batches | inventory.view | — | PASSED | NOT APPLICABLE | PASSED |
| recipes | recipes | restaurant.recipes | restaurant.recipes | PASSED | PASSED | PASSED |
| recipe-items | recipe_items | restaurant.recipes | restaurant.recipes | PASSED | PASSED | PASSED |
| barcodes | product_barcodes | products.view | products.edit | PASSED | PASSED | PASSED |
| stock-counts | stock_counts | inventory.view | — | PASSED | NOT APPLICABLE | PASSED |
| stock-reservations | inventory_reservations | inventory.view | — | PASSED | NOT APPLICABLE | PASSED |
| label-batches | label_batches | products.view | — | PASSED | NOT APPLICABLE | PASSED |
| applicants | hr_applicants | hr.view | hr.manage | PASSED | PASSED | PASSED |
| interviews | hr_interviews | hr.view | hr.manage | PASSED | PASSED | PASSED |
| goals | hr_goals | hr.view | hr.manage | PASSED | PASSED | PASSED |
| reviews | hr_reviews | hr.view | hr.manage | PASSED | PASSED | PASSED |
| contracts | hr_contracts | hr.view | hr.manage | PASSED | PASSED | PASSED |
| reservations | reservations | restaurant.tables | — | PASSED | NOT APPLICABLE | PASSED |
| branches | branches | dashboard.view | settings.manage | PASSED | PASSED | PASSED |
| warehouses | warehouses | inventory.view | settings.manage | PASSED | PASSED | PASSED |
| units | units | products.view | products.edit | PASSED | PASSED | PASSED |
| conversions | unit_conversions | products.view | products.edit | PASSED | PASSED | PASSED |
| categories | product_categories | products.view | products.edit | PASSED | PASSED | PASSED |
| suppliers | suppliers | suppliers.view | suppliers.manage | PASSED | PASSED | PASSED |
| customers | customers | customers.view | customers.manage | PASSED | PASSED | PASSED |
| accounts | accounts | accounting.view | accounting.journal | PASSED | PASSED | PASSED |
| analytical | analytical_accounts | accounting.view | accounting.journal | PASSED | PASSED | PASSED |
| taxes | taxes | accounting.view | settings.manage | PASSED | PASSED | PASSED |
| banks | banks | accounting.view | accounting.journal | PASSED | PASSED | PASSED |
| assets | assets | accounting.view | accounting.journal | PASSED | PASSED | PASSED |
| budgets | budgets | accounting.view | accounting.journal | PASSED | PASSED | PASSED |
| employees | employees | hr.view | hr.manage | PASSED | PASSED | PASSED |
| tables | restaurant_tables | restaurant.tables | restaurant.tables | PASSED | PASSED | PASSED |
| pricing | pricing_rules | products.view | products.edit | PASSED | PASSED | PASSED |
| audit | audit_logs | audit.view | — | PASSED | NOT APPLICABLE | PASSED |
| balances | inventory_balances | inventory.view | — | PASSED | NOT APPLICABLE | PASSED |
| receipts | goods_receipts | purchases.view | — | PASSED | NOT APPLICABLE | PASSED |
| attendance | attendance | hr.view | — | PASSED | NOT APPLICABLE | PASSED |
| leave | leave_requests | hr.view | — | PASSED | NOT APPLICABLE | PASSED |
| payroll | payroll | hr.view | — | PASSED | NOT APPLICABLE | PASSED |
| journals | journal_entries | accounting.view | — | PASSED | NOT APPLICABLE | PASSED |
| customer-invoices | customer_invoices | accounting.view | — | PASSED | NOT APPLICABLE | PASSED |
| supplier-invoices | supplier_invoices | purchases.view | — | PASSED | NOT APPLICABLE | PASSED |

## Action forms

| Action | Permission | Field keys | Exact grant and denial |
| --- | --- | --- | --- |
| purchase-return | purchases.receive | receiptItemId, quantity, creditAmount, invoiceId, notes | PASSED |
| supplier-credit-refund | purchases.pay | id, amount, method | PASSED |
| bank-reconcile | accounting.reconcile | branchId, bankId, date, statementBalance | PASSED |
| reward-redeem | customers.manage | branchId, customerId, rewardId | PASSED |
| reward-cancel | customers.manage | id | PASSED |
| gift-issue | customers.manage | branchId, value, method, expiresOn | PASSED |
| gift-toggle | customers.manage | id, status | PASSED |
| batch-enable | inventory.adjust | productId | PASSED |
| batch-receive | inventory.receive | warehouseId, productId, lotCode, expiresOn, quantity, unitCost | PASSED |
| batch-expiry | inventory.adjust | id, expiresOn | PASSED |
| campaign-queue | customers.manage | id | PASSED |
| payroll-pay | hr.manage | id, method | PASSED |
| stock-count | inventory.count | warehouseId, productId, expectedQuantity, countedQuantity, batchId, notes | PASSED |
| stock-reserve | inventory.adjust | warehouseId, productId, quantity, reference | PASSED |
| stock-release | inventory.adjust | id | PASSED |
| reservation-create | restaurant.tables | tableId, guestName, guestPhone, partySize, startsAt, duration | PASSED |
| reservation-cancel | restaurant.tables | id, status | PASSED |
| hr-checkin | hr.manage | employeeId | PASSED |
| hr-checkout | hr.manage | employeeId | PASSED |
| leave-request | hr.manage | employeeId, leaveType, from, to | PASSED |
| leave-decision | hr.manage | id, status | PASSED |
| payroll-run | hr.manage | employeeId, from, to, deductions | PASSED |
| payroll-approve | hr.manage | id | PASSED |
| journal | accounting.journal | branchId, date, debitAccountId, creditAccountId, amount, memo | PASSED |
| expense | accounting.journal | branchId, date, debitAccountId, creditAccountId, amount, memo | PASSED |
| income | accounting.journal | branchId, date, debitAccountId, creditAccountId, amount, memo | PASSED |
| customer-payment | cash.move | id, amount, method, reference | PASSED |
| supplier-payment | purchases.pay | id, amount, method, reference | PASSED |
| supplier-invoice | purchases.create | branchId, receiptId, supplierId, number, date, amount, taxAmount | PASSED |

## Preset permission matrix

| Permission | System admin | Supervisor | Customer service | Support approver |
| --- | --- | --- | --- | --- |
| salesportal.access | Yes | Yes | — | — |
| devices.inspect | Yes | Yes | — | — |
| devices.service | Yes | Yes | — | — |
| online.shipping | Yes | Yes | — | — |
| online.commissions | Yes | — | — | — |
| online.view | Yes | Yes | — | — |
| online.create | Yes | Yes | — | — |
| online.import | Yes | — | — | — |
| online.prepare | Yes | Yes | — | — |
| online.dispatch | Yes | Yes | — | — |
| online.deliver | Yes | Yes | — | — |
| online.return | Yes | Yes | — | — |
| online.finance | Yes | — | — | — |
| online.couriers | Yes | Yes | — | — |
| online.print | Yes | Yes | — | — |
| backend.view | Yes | — | — | — |
| backend.manage | Yes | — | — | — |
| backend.maintenance | Yes | — | — | — |
| backend.users | Yes | — | — | — |
| backend.backup | Yes | — | — | — |
| backend.audit | Yes | — | — | — |
| system.admin | Yes | — | — | — |
| dashboard.view | Yes | Yes | Yes | Yes |
| products.view | Yes | Yes | — | — |
| products.create | Yes | Yes | — | — |
| products.edit | Yes | Yes | — | — |
| products.archive | Yes | — | — | — |
| inventory.view | Yes | Yes | — | — |
| inventory.receive | Yes | Yes | — | — |
| inventory.issue | Yes | Yes | — | — |
| inventory.adjust | Yes | — | — | — |
| inventory.count | Yes | Yes | — | — |
| inventory.transfer | Yes | Yes | — | — |
| transfers.create | Yes | Yes | — | — |
| transfers.approve | Yes | Yes | — | — |
| transfers.dispatch | Yes | Yes | — | — |
| transfers.receive | Yes | Yes | — | — |
| purchases.view | Yes | Yes | — | — |
| purchases.create | Yes | Yes | — | — |
| purchases.approve | Yes | — | — | — |
| purchases.receive | Yes | Yes | — | — |
| purchases.pay | Yes | — | — | — |
| sales.view | Yes | Yes | Yes | — |
| sales.create | Yes | Yes | — | — |
| sales.return | Yes | Yes | — | — |
| sales.discount | Yes | — | — | — |
| sales.void | Yes | — | — | — |
| customers.view | Yes | Yes | Yes | — |
| customers.manage | Yes | Yes | — | — |
| suppliers.view | Yes | Yes | — | — |
| suppliers.manage | Yes | Yes | — | — |
| cash.view | Yes | — | — | — |
| cash.move | Yes | — | — | — |
| shifts.open | Yes | Yes | — | — |
| shifts.close | Yes | Yes | — | — |
| accounting.view | Yes | — | — | — |
| accounting.journal | Yes | — | — | — |
| accounting.reconcile | Yes | — | — | — |
| reports.view | Yes | Yes | — | — |
| users.view | Yes | — | — | — |
| users.manage | Yes | — | — | — |
| roles.manage | Yes | — | — | — |
| settings.manage | Yes | — | — | — |
| settings.identity | Yes | — | — | — |
| settings.tax | Yes | — | — | — |
| settings.sales | Yes | — | — | — |
| settings.receipts | Yes | — | — | — |
| settings.operations | Yes | — | — | — |
| settings.inventory | Yes | — | — | — |
| audit.view | Yes | — | — | — |
| restaurant.tables | Yes | — | — | — |
| restaurant.orders | Yes | — | — | — |
| restaurant.kitchen | Yes | — | — | — |
| restaurant.recipes | Yes | — | — | — |
| restaurant.delivery | Yes | — | — | — |
| hr.view | Yes | — | — | — |
| hr.manage | Yes | — | — | — |
| notifications.view | Yes | Yes | Yes | Yes |
| support.view | Yes | Yes | Yes | Yes |
| support.create | Yes | Yes | Yes | — |
| support.reply | Yes | Yes | Yes | — |
| support.manage | Yes | Yes | Yes | — |
| support.approve | Yes | Yes | — | Yes |
| support.assign | Yes | Yes | Yes | — |

## Native JSX control declarations

| ID | Source | Tag | Static label or type | Every state |
| --- | --- | --- | --- | --- |
| 1 | src/app/backend/page.tsx#L462 | form |  | NOT TESTED |
| 2 | src/app/backend/page.tsx#L466 | input | "password" | NOT TESTED |
| 3 | src/app/backend/page.tsx#L492 | a |  | NOT TESTED |
| 4 | src/app/backend/page.tsx#L515 | a |  | NOT TESTED |
| 5 | src/app/backend/page.tsx#L518 | button | "button" | NOT TESTED |
| 6 | src/app/backend/page.tsx#L555 | button |  | NOT TESTED |
| 7 | src/app/backend/page.tsx#L576 | a | "الصفحة الرئيسية للباك إند" | NOT TESTED |
| 8 | src/app/backend/page.tsx#L579 | a |  | NOT TESTED |
| 9 | src/app/backend/page.tsx#L580 | button | "button" | NOT TESTED |
| 10 | src/app/backend/page.tsx#L581 | button | "button" | NOT TESTED |
| 11 | src/app/backend/page.tsx#L584 | a |  | NOT TESTED |
| 12 | src/app/backend/page.tsx#L595 | a |  | NOT TESTED |
| 13 | src/app/backend/page.tsx#L610 | form |  | NOT TESTED |
| 14 | src/app/backend/page.tsx#L611 | input | "checkbox" | NOT TESTED |
| 15 | src/app/backend/page.tsx#L612 | select |  | NOT TESTED |
| 16 | src/app/backend/page.tsx#L612 | option |  | NOT TESTED |
| 17 | src/app/backend/page.tsx#L613 | input | "password" | NOT TESTED |
| 18 | src/app/backend/page.tsx#L614 | input | "password" | NOT TESTED |
| 19 | src/app/backend/page.tsx#L615 | button | "submit" | NOT TESTED |
| 20 | src/app/backend/page.tsx#L622 | form |  | NOT TESTED |
| 21 | src/app/backend/page.tsx#L623 | input | "password" | NOT TESTED |
| 22 | src/app/backend/page.tsx#L624 | input | "password" | NOT TESTED |
| 23 | src/app/backend/page.tsx#L625 | input | "password" | NOT TESTED |
| 24 | src/app/backend/page.tsx#L626 | button | "submit" | NOT TESTED |
| 25 | src/app/backend/page.tsx#L632 | input | "رسالة الصيانة" | NOT TESTED |
| 26 | src/app/backend/page.tsx#L633 | button |  | NOT TESTED |
| 27 | src/app/backend/page.tsx#L638 | a |  | NOT TESTED |
| 28 | src/app/backend/page.tsx#L651 | details |  | NOT TESTED |
| 29 | src/app/backend/page.tsx#L652 | summary |  | NOT TESTED |
| 30 | src/app/backend/page.tsx#L683 | button | "button" | NOT TESTED |
| 31 | src/app/backend/page.tsx#L683 | button | "button" | NOT TESTED |
| 32 | src/app/backend/page.tsx#L683 | button | "button" | NOT TESTED |
| 33 | src/app/backend/page.tsx#L683 | button | "button" | NOT TESTED |
| 34 | src/app/backend/page.tsx#L683 | input | "checkbox" | NOT TESTED |
| 35 | src/app/backend/page.tsx#L687 | a |  | NOT TESTED |
| 36 | src/app/backend/page.tsx#L687 | button | "button" | NOT TESTED |
| 37 | src/app/backend/page.tsx#L688 | input | "بحث في الحسابات" | NOT TESTED |
| 38 | src/app/backend/page.tsx#L688 | select | "تصفية الحسابات حسب الحالة" | NOT TESTED |
| 39 | src/app/backend/page.tsx#L688 | option |  | NOT TESTED |
| 40 | src/app/backend/page.tsx#L688 | option |  | NOT TESTED |
| 41 | src/app/backend/page.tsx#L688 | option |  | NOT TESTED |
| 42 | src/app/backend/page.tsx#L689 | table |  | NOT TESTED |
| 43 | src/app/backend/page.tsx#L689 | button | "button" | NOT TESTED |
| 44 | src/app/backend/page.tsx#L695 | form |  | NOT TESTED |
| 45 | src/app/backend/page.tsx#L696 | select |  | NOT TESTED |
| 46 | src/app/backend/page.tsx#L696 | option |  | NOT TESTED |
| 47 | src/app/backend/page.tsx#L697 | select |  | NOT TESTED |
| 48 | src/app/backend/page.tsx#L697 | option |  | NOT TESTED |
| 49 | src/app/backend/page.tsx#L698 | input | "datetime-local" | NOT TESTED |
| 50 | src/app/backend/page.tsx#L699 | input | "datetime-local" | NOT TESTED |
| 51 | src/app/backend/page.tsx#L700 | input |  | NOT TESTED |
| 52 | src/app/backend/page.tsx#L701 | button | "submit" | NOT TESTED |
| 53 | src/app/backend/page.tsx#L703 | table |  | NOT TESTED |
| 54 | src/app/backend/page.tsx#L704 | button | "button" | NOT TESTED |
| 55 | src/app/backend/page.tsx#L712 | table |  | NOT TESTED |
| 56 | src/app/error.tsx#L41 | button | "button" | NOT TESTED |
| 57 | src/app/error.tsx#L42 | a |  | NOT TESTED |
| 58 | src/app/global-error.tsx#L17 | button | "button" | NOT TESTED |
| 59 | src/app/global-error.tsx#L18 | a |  | NOT TESTED |
| 60 | src/app/operations/page.tsx#L44 | input | {type} | NOT TESTED |
| 61 | src/app/operations/page.tsx#L45 | select |  | NOT TESTED |
| 62 | src/app/operations/page.tsx#L45 | option |  | NOT TESTED |
| 63 | src/app/operations/page.tsx#L45 | option |  | NOT TESTED |
| 64 | src/app/operations/page.tsx#L52 | a |  | NOT TESTED |
| 65 | src/app/operations/page.tsx#L52 | a |  | NOT TESTED |
| 66 | src/app/operations/page.tsx#L52 | button | "button" | NOT TESTED |
| 67 | src/app/operations/page.tsx#L52 | button |  | NOT TESTED |
| 68 | src/app/operations/page.tsx#L53 | button | "button" | NOT TESTED |
| 69 | src/app/operations/page.tsx#L55 | button |  | NOT TESTED |
| 70 | src/app/operations/page.tsx#L55 | a |  | NOT TESTED |
| 71 | src/app/operations/page.tsx#L56 | select |  | NOT TESTED |
| 72 | src/app/operations/page.tsx#L56 | option |  | NOT TESTED |
| 73 | src/app/operations/page.tsx#L56 | input |  | NOT TESTED |
| 74 | src/app/operations/page.tsx#L58 | select |  | NOT TESTED |
| 75 | src/app/operations/page.tsx#L58 | option |  | NOT TESTED |
| 76 | src/app/operations/page.tsx#L58 | option |  | NOT TESTED |
| 77 | src/app/operations/page.tsx#L58 | input |  | NOT TESTED |
| 78 | src/app/operations/page.tsx#L58 | button | "button" | NOT TESTED |
| 79 | src/app/operations/page.tsx#L58 | a |  | NOT TESTED |
| 80 | src/app/operations/page.tsx#L58 | a |  | NOT TESTED |
| 81 | src/app/operations/page.tsx#L59 | form |  | NOT TESTED |
| 82 | src/app/operations/page.tsx#L60 | select |  | NOT TESTED |
| 83 | src/app/operations/page.tsx#L60 | option |  | NOT TESTED |
| 84 | src/app/operations/page.tsx#L60 | option |  | NOT TESTED |
| 85 | src/app/operations/page.tsx#L60 | select |  | NOT TESTED |
| 86 | src/app/operations/page.tsx#L60 | option |  | NOT TESTED |
| 87 | src/app/operations/page.tsx#L61 | select |  | NOT TESTED |
| 88 | src/app/operations/page.tsx#L61 | option |  | NOT TESTED |
| 89 | src/app/operations/page.tsx#L61 | option |  | NOT TESTED |
| 90 | src/app/operations/page.tsx#L61 | option |  | NOT TESTED |
| 91 | src/app/operations/page.tsx#L61 | option |  | NOT TESTED |
| 92 | src/app/operations/page.tsx#L61 | input |  | NOT TESTED |
| 93 | src/app/operations/page.tsx#L61 | input | "file" | NOT TESTED |
| 94 | src/app/operations/page.tsx#L62 | input | "checkbox" | NOT TESTED |
| 95 | src/app/operations/page.tsx#L66 | input | "checkbox" | NOT TESTED |
| 96 | src/app/operations/page.tsx#L72 | button |  | NOT TESTED |
| 97 | src/app/operations/page.tsx#L72 | button | "button" | NOT TESTED |
| 98 | src/app/operations/page.tsx#L74 | button |  | NOT TESTED |
| 99 | src/app/operations/page.tsx#L75 | button |  | NOT TESTED |
| 100 | src/app/operations/page.tsx#L76 | button |  | NOT TESTED |
| 101 | src/app/operations/page.tsx#L77 | button |  | NOT TESTED |
| 102 | src/app/operations/page.tsx#L78 | button |  | NOT TESTED |
| 103 | src/app/operations/page.tsx#L79 | button |  | NOT TESTED |
| 104 | src/app/operations/page.tsx#L79 | button |  | NOT TESTED |
| 105 | src/app/operations/page.tsx#L83 | a |  | NOT TESTED |
| 106 | src/app/operations/page.tsx#L85 | table |  | NOT TESTED |
| 107 | src/app/operations/page.tsx#L86 | a |  | NOT TESTED |
| 108 | src/app/operations/page.tsx#L87 | table |  | NOT TESTED |
| 109 | src/app/operations/page.tsx#L87 | button |  | NOT TESTED |
| 110 | src/app/operations/page.tsx#L87 | button |  | NOT TESTED |
| 111 | src/app/operations/page.tsx#L88 | table |  | NOT TESTED |
| 112 | src/app/operations/page.tsx#L88 | button |  | NOT TESTED |
| 113 | src/app/operations/page.tsx#L89 | button |  | NOT TESTED |
| 114 | src/app/operations/page.tsx#L89 | table |  | NOT TESTED |
| 115 | src/app/operations/page.tsx#L89 | button |  | NOT TESTED |
| 116 | src/app/operations/page.tsx#L89 | button |  | NOT TESTED |
| 117 | src/app/operations/page.tsx#L89 | button |  | NOT TESTED |
| 118 | src/app/operations/page.tsx#L90 | table |  | NOT TESTED |
| 119 | src/app/operations/page.tsx#L90 | button |  | NOT TESTED |
| 120 | src/app/sales-portal/page.tsx#L49 | input | {type} | NOT TESTED |
| 121 | src/app/sales-portal/page.tsx#L50 | a |  | NOT TESTED |
| 122 | src/app/sales-portal/page.tsx#L50 | button | "button" | NOT TESTED |
| 123 | src/app/sales-portal/page.tsx#L50 | button |  | NOT TESTED |
| 124 | src/app/sales-portal/page.tsx#L50 | button |  | NOT TESTED |
| 125 | src/app/sales-portal/page.tsx#L52 | form |  | NOT TESTED |
| 126 | src/app/sales-portal/page.tsx#L52 | input |  | NOT TESTED |
| 127 | src/app/sales-portal/page.tsx#L52 | input | "password" | NOT TESTED |
| 128 | src/app/sales-portal/page.tsx#L52 | button |  | NOT TESTED |
| 129 | src/app/sales-portal/page.tsx#L52 | button | "button" | NOT TESTED |
| 130 | src/app/sales-portal/page.tsx#L54 | button | "button" | NOT TESTED |
| 131 | src/app/sales-portal/page.tsx#L55 | button | "button" | NOT TESTED |
| 132 | src/app/sales-portal/page.tsx#L56 | button | "button" | NOT TESTED |
| 133 | src/app/sales-portal/page.tsx#L57 | button | "button" | NOT TESTED |
| 134 | src/app/sales-portal/page.tsx#L58 | button | "button" | NOT TESTED |
| 135 | src/app/sales-portal/page.tsx#L59 | button | "button" | NOT TESTED |
| 136 | src/app/sales-portal/page.tsx#L60 | button | "button" | NOT TESTED |
| 137 | src/app/sales-portal/page.tsx#L62 | form |  | NOT TESTED |
| 138 | src/app/sales-portal/page.tsx#L63 | select |  | NOT TESTED |
| 139 | src/app/sales-portal/page.tsx#L63 | option |  | NOT TESTED |
| 140 | src/app/sales-portal/page.tsx#L64 | select |  | NOT TESTED |
| 141 | src/app/sales-portal/page.tsx#L64 | option |  | NOT TESTED |
| 142 | src/app/sales-portal/page.tsx#L64 | option |  | NOT TESTED |
| 143 | src/app/sales-portal/page.tsx#L65 | select |  | NOT TESTED |
| 144 | src/app/sales-portal/page.tsx#L65 | option |  | NOT TESTED |
| 145 | src/app/sales-portal/page.tsx#L65 | option |  | NOT TESTED |
| 146 | src/app/sales-portal/page.tsx#L68 | button | "button" | NOT TESTED |
| 147 | src/app/sales-portal/page.tsx#L69 | input |  | NOT TESTED |
| 148 | src/app/sales-portal/page.tsx#L70 | button | "button" | NOT TESTED |
| 149 | src/app/sales-portal/page.tsx#L72 | table |  | NOT TESTED |
| 150 | src/app/sales-portal/page.tsx#L72 | input | {'كمية '+p.name} | NOT TESTED |
| 151 | src/app/sales-portal/page.tsx#L72 | button | "button" | NOT TESTED |
| 152 | src/app/sales-portal/page.tsx#L73 | button |  | NOT TESTED |
| 153 | src/app/sales-portal/page.tsx#L74 | select |  | NOT TESTED |
| 154 | src/app/sales-portal/page.tsx#L74 | option |  | NOT TESTED |
| 155 | src/app/sales-portal/page.tsx#L74 | option |  | NOT TESTED |
| 156 | src/app/sales-portal/page.tsx#L74 | option |  | NOT TESTED |
| 157 | src/app/sales-portal/page.tsx#L74 | table |  | NOT TESTED |
| 158 | src/app/sales-portal/page.tsx#L74 | button |  | NOT TESTED |
| 159 | src/app/sales-portal/page.tsx#L74 | button |  | NOT TESTED |
| 160 | src/components/active-shifts.tsx#L77 | button | "button" | NOT TESTED |
| 161 | src/components/active-shifts.tsx#L84 | button | "button" | NOT TESTED |
| 162 | src/components/admin-license.tsx#L301 | button | "button" | NOT TESTED |
| 163 | src/components/admin-license.tsx#L314 | button | "button" | NOT TESTED |
| 164 | src/components/admin-license.tsx#L384 | button | "button" | NOT TESTED |
| 165 | src/components/admin-license.tsx#L402 | button | "button" | NOT TESTED |
| 166 | src/components/admin-license.tsx#L435 | button | "button" | NOT TESTED |
| 167 | src/components/admin-license.tsx#L470 | button | "button" | NOT TESTED |
| 168 | src/components/admin-license.tsx#L490 | button | "button" | NOT TESTED |
| 169 | src/components/admin-license.tsx#L510 | button | "button" | NOT TESTED |
| 170 | src/components/admin-license.tsx#L546 | select |  | NOT TESTED |
| 171 | src/components/admin-license.tsx#L553 | option |  | NOT TESTED |
| 172 | src/components/admin-license.tsx#L554 | option |  | NOT TESTED |
| 173 | src/components/admin-license.tsx#L555 | option |  | NOT TESTED |
| 174 | src/components/admin-license.tsx#L556 | option |  | NOT TESTED |
| 175 | src/components/admin-license.tsx#L557 | option |  | NOT TESTED |
| 176 | src/components/admin-license.tsx#L558 | option |  | NOT TESTED |
| 177 | src/components/admin-license.tsx#L559 | option |  | NOT TESTED |
| 178 | src/components/admin-license.tsx#L560 | option |  | NOT TESTED |
| 179 | src/components/admin-license.tsx#L564 | button | "button" | NOT TESTED |
| 180 | src/components/admin-license.tsx#L599 | form |  | NOT TESTED |
| 181 | src/components/admin-license.tsx#L604 | input | "text" | NOT TESTED |
| 182 | src/components/admin-license.tsx#L628 | select |  | NOT TESTED |
| 183 | src/components/admin-license.tsx#L634 | option |  | NOT TESTED |
| 184 | src/components/admin-license.tsx#L635 | option |  | NOT TESTED |
| 185 | src/components/admin-license.tsx#L636 | option |  | NOT TESTED |
| 186 | src/components/admin-license.tsx#L637 | option |  | NOT TESTED |
| 187 | src/components/admin-license.tsx#L638 | option |  | NOT TESTED |
| 188 | src/components/admin-license.tsx#L639 | option |  | NOT TESTED |
| 189 | src/components/admin-license.tsx#L640 | option |  | NOT TESTED |
| 190 | src/components/admin-license.tsx#L641 | option |  | NOT TESTED |
| 191 | src/components/admin-license.tsx#L645 | button | "submit" | NOT TESTED |
| 192 | src/components/admin-license.tsx#L670 | button | "button" | NOT TESTED |
| 193 | src/components/admin-license.tsx#L679 | textarea |  | NOT TESTED |
| 194 | src/components/admin-license.tsx#L707 | form |  | NOT TESTED |
| 195 | src/components/admin-license.tsx#L708 | textarea |  | NOT TESTED |
| 196 | src/components/admin-license.tsx#L728 | button | "submit" | NOT TESTED |
| 197 | src/components/admin-license.tsx#L757 | button | "button" | NOT TESTED |
| 198 | src/components/ai-chatbot.tsx#L527 | button | "button" | NOT TESTED |
| 199 | src/components/ai-chatbot.tsx#L567 | button | "button" | NOT TESTED |
| 200 | src/components/ai-chatbot.tsx#L580 | button | "button" | NOT TESTED |
| 201 | src/components/ai-chatbot.tsx#L593 | button | "button" | NOT TESTED |
| 202 | src/components/ai-chatbot.tsx#L611 | button | "button" | NOT TESTED |
| 203 | src/components/ai-chatbot.tsx#L620 | button | "button" | NOT TESTED |
| 204 | src/components/ai-chatbot.tsx#L629 | button | "button" | NOT TESTED |
| 205 | src/components/ai-chatbot.tsx#L638 | button | "button" | NOT TESTED |
| 206 | src/components/ai-chatbot.tsx#L673 | button | "button" | NOT TESTED |
| 207 | src/components/ai-chatbot.tsx#L682 | button | "button" | NOT TESTED |
| 208 | src/components/ai-chatbot.tsx#L699 | button |  | NOT TESTED |
| 209 | src/components/ai-chatbot.tsx#L738 | form |  | NOT TESTED |
| 210 | src/components/ai-chatbot.tsx#L745 | button | "button" | NOT TESTED |
| 211 | src/components/ai-chatbot.tsx#L755 | input | "text" | NOT TESTED |
| 212 | src/components/ai-chatbot.tsx#L764 | button | "submit" | NOT TESTED |
| 213 | src/components/ai-chatbot.tsx#L785 | form |  | NOT TESTED |
| 214 | src/components/ai-chatbot.tsx#L788 | input | "text" | NOT TESTED |
| 215 | src/components/ai-chatbot.tsx#L796 | button | "submit" | NOT TESTED |
| 216 | src/components/ai-chatbot.tsx#L866 | button |  | NOT TESTED |
| 217 | src/components/ai-chatbot.tsx#L902 | form |  | NOT TESTED |
| 218 | src/components/ai-chatbot.tsx#L905 | input | "text" | NOT TESTED |
| 219 | src/components/ai-chatbot.tsx#L918 | select |  | NOT TESTED |
| 220 | src/components/ai-chatbot.tsx#L919 | option |  | NOT TESTED |
| 221 | src/components/ai-chatbot.tsx#L920 | option |  | NOT TESTED |
| 222 | src/components/ai-chatbot.tsx#L921 | option |  | NOT TESTED |
| 223 | src/components/ai-chatbot.tsx#L922 | option |  | NOT TESTED |
| 224 | src/components/ai-chatbot.tsx#L923 | option |  | NOT TESTED |
| 225 | src/components/ai-chatbot.tsx#L924 | option |  | NOT TESTED |
| 226 | src/components/ai-chatbot.tsx#L925 | option |  | NOT TESTED |
| 227 | src/components/ai-chatbot.tsx#L931 | select |  | NOT TESTED |
| 228 | src/components/ai-chatbot.tsx#L932 | option |  | NOT TESTED |
| 229 | src/components/ai-chatbot.tsx#L933 | option |  | NOT TESTED |
| 230 | src/components/ai-chatbot.tsx#L934 | option |  | NOT TESTED |
| 231 | src/components/ai-chatbot.tsx#L935 | option |  | NOT TESTED |
| 232 | src/components/ai-chatbot.tsx#L943 | select |  | NOT TESTED |
| 233 | src/components/ai-chatbot.tsx#L944 | option |  | NOT TESTED |
| 234 | src/components/ai-chatbot.tsx#L946 | option |  | NOT TESTED |
| 235 | src/components/ai-chatbot.tsx#L957 | input | "text" | NOT TESTED |
| 236 | src/components/ai-chatbot.tsx#L966 | input | "tel" | NOT TESTED |
| 237 | src/components/ai-chatbot.tsx#L977 | textarea |  | NOT TESTED |
| 238 | src/components/ai-chatbot.tsx#L988 | button | "submit" | NOT TESTED |
| 239 | src/components/ai-chatbot.tsx#L1009 | a |  | NOT TESTED |
| 240 | src/components/ai-chatbot.tsx#L1021 | button |  | NOT TESTED |
| 241 | src/components/ai-chatbot.tsx#L1044 | button |  | NOT TESTED |
| 242 | src/components/ai-chatbot.tsx#L1067 | button |  | NOT TESTED |
| 243 | src/components/app-overlays.tsx#L9 | button | "button" | NOT TESTED |
| 244 | src/components/carrier-order.tsx#L322 | button | "button" | NOT TESTED |
| 245 | src/components/carrier-order.tsx#L364 | input | "text" | NOT TESTED |
| 246 | src/components/carrier-order.tsx#L379 | button | "button" | NOT TESTED |
| 247 | src/components/carrier-order.tsx#L420 | input | "text" | NOT TESTED |
| 248 | src/components/carrier-order.tsx#L439 | input | "password" | NOT TESTED |
| 249 | src/components/carrier-order.tsx#L457 | button | "button" | NOT TESTED |
| 250 | src/components/carrier-order.tsx#L522 | button | "button" | NOT TESTED |
| 251 | src/components/carrier-order.tsx#L549 | button | "button" | NOT TESTED |
| 252 | src/components/carrier-order.tsx#L569 | button | "button" | NOT TESTED |
| 253 | src/components/carrier-order.tsx#L627 | a |  | NOT TESTED |
| 254 | src/components/carrier-order.tsx#L644 | a |  | NOT TESTED |
| 255 | src/components/carrier-order.tsx#L728 | button | "button" | NOT TESTED |
| 256 | src/components/carrier-order.tsx#L748 | button | "button" | NOT TESTED |
| 257 | src/components/carrier-order.tsx#L810 | input | "text" | NOT TESTED |
| 258 | src/components/carrier-order.tsx#L826 | option |  | NOT TESTED |
| 259 | src/components/carrier-order.tsx#L835 | input | "text" | NOT TESTED |
| 260 | src/components/carrier-order.tsx#L854 | input | "text" | NOT TESTED |
| 261 | src/components/carrier-order.tsx#L874 | input | "text" | NOT TESTED |
| 262 | src/components/carrier-order.tsx#L902 | input | "number" | NOT TESTED |
| 263 | src/components/carrier-order.tsx#L923 | select |  | NOT TESTED |
| 264 | src/components/carrier-order.tsx#L935 | option |  | NOT TESTED |
| 265 | src/components/carrier-order.tsx#L936 | option |  | NOT TESTED |
| 266 | src/components/carrier-order.tsx#L942 | input | "checkbox" | NOT TESTED |
| 267 | src/components/carrier-order.tsx#L957 | input | "text" | NOT TESTED |
| 268 | src/components/carrier-order.tsx#L975 | button | "button" | NOT TESTED |
| 269 | src/components/carrier-order.tsx#L1009 | input | "text" | NOT TESTED |
| 270 | src/components/carrier-order.tsx#L1026 | button | "button" | NOT TESTED |
| 271 | src/components/courier-contact.tsx#L7 | a | {'اتصل بالمندوب على '+phone} | NOT TESTED |
| 272 | src/components/customer-order-history.tsx#L61 | form | "search" | NOT TESTED |
| 273 | src/components/customer-order-history.tsx#L62 | input | "search" | NOT TESTED |
| 274 | src/components/customer-order-history.tsx#L63 | input | "date" | NOT TESTED |
| 275 | src/components/customer-order-history.tsx#L64 | input | "date" | NOT TESTED |
| 276 | src/components/customer-order-history.tsx#L65 | button | "button" | NOT TESTED |
| 277 | src/components/customer-order-history.tsx#L68 | table | "table" | NOT TESTED |
| 278 | src/components/customer-order-history.tsx#L77 | details |  | NOT TESTED |
| 279 | src/components/customer-order-history.tsx#L78 | summary |  | NOT TESTED |
| 280 | src/components/customer-order-history.tsx#L79 | form |  | NOT TESTED |
| 281 | src/components/customer-order-history.tsx#L80 | select |  | NOT TESTED |
| 282 | src/components/customer-order-history.tsx#L80 | option |  | NOT TESTED |
| 283 | src/components/customer-order-history.tsx#L81 | textarea |  | NOT TESTED |
| 284 | src/components/customer-order-history.tsx#L82 | button |  | NOT TESTED |
| 285 | src/components/customer-order-history.tsx#L85 | a | {`عرض أو طباعة إيصال الفاتورة ${order.sale_number}`} | NOT TESTED |
| 286 | src/components/customer-pages.tsx#L39 | a |  | NOT TESTED |
| 287 | src/components/customer-pages.tsx#L40 | a |  | NOT TESTED |
| 288 | src/components/customer-pages.tsx#L41 | a |  | NOT TESTED |
| 289 | src/components/customer-pages.tsx#L42 | a |  | NOT TESTED |
| 290 | src/components/customer-pages.tsx#L43 | button | "button" | NOT TESTED |
| 291 | src/components/customer-pages.tsx#L88 | form |  | NOT TESTED |
| 292 | src/components/customer-pages.tsx#L92 | input | "tel" | NOT TESTED |
| 293 | src/components/customer-pages.tsx#L93 | input |  | NOT TESTED |
| 294 | src/components/customer-pages.tsx#L96 | button |  | NOT TESTED |
| 295 | src/components/customer-pages.tsx#L96 | button | "button" | NOT TESTED |
| 296 | src/components/customer-pages.tsx#L129 | a |  | NOT TESTED |
| 297 | src/components/customer-pages.tsx#L129 | button | "button" | NOT TESTED |
| 298 | src/components/customer-pages.tsx#L131 | button |  | NOT TESTED |
| 299 | src/components/customer-pages.tsx#L136 | form |  | NOT TESTED |
| 300 | src/components/customer-pages.tsx#L136 | input |  | NOT TESTED |
| 301 | src/components/customer-pages.tsx#L136 | button |  | NOT TESTED |
| 302 | src/components/customer-pages.tsx#L137 | a |  | NOT TESTED |
| 303 | src/components/customer-pages.tsx#L182 | form |  | NOT TESTED |
| 304 | src/components/customer-pages.tsx#L185 | button | "button" | NOT TESTED |
| 305 | src/components/customer-pages.tsx#L186 | select |  | NOT TESTED |
| 306 | src/components/customer-pages.tsx#L186 | option |  | NOT TESTED |
| 307 | src/components/customer-pages.tsx#L186 | option |  | NOT TESTED |
| 308 | src/components/customer-pages.tsx#L186 | input |  | NOT TESTED |
| 309 | src/components/customer-pages.tsx#L186 | input | "tel" | NOT TESTED |
| 310 | src/components/customer-pages.tsx#L186 | input | "number" | NOT TESTED |
| 311 | src/components/customer-pages.tsx#L186 | input | "datetime-local" | NOT TESTED |
| 312 | src/components/customer-pages.tsx#L187 | button |  | NOT TESTED |
| 313 | src/components/customer-pages.tsx#L215 | button |  | NOT TESTED |
| 314 | src/components/customer-pages.tsx#L215 | button |  | NOT TESTED |
| 315 | src/components/customer-pages.tsx#L215 | button |  | NOT TESTED |
| 316 | src/components/customer-pages.tsx#L215 | button |  | NOT TESTED |
| 317 | src/components/customer-pages.tsx#L258 | a |  | NOT TESTED |
| 318 | src/components/customer-pages.tsx#L259 | a |  | NOT TESTED |
| 319 | src/components/customer-pages.tsx#L260 | a |  | NOT TESTED |
| 320 | src/components/customer-pages.tsx#L261 | button | "button" | NOT TESTED |
| 321 | src/components/customer-pages.tsx#L276 | select | "تصفية التقييمات حسب الحالة" | NOT TESTED |
| 322 | src/components/customer-pages.tsx#L277 | option |  | NOT TESTED |
| 323 | src/components/customer-pages.tsx#L278 | option |  | NOT TESTED |
| 324 | src/components/customer-pages.tsx#L279 | option |  | NOT TESTED |
| 325 | src/components/customer-pages.tsx#L280 | option |  | NOT TESTED |
| 326 | src/components/customer-pages.tsx#L286 | button |  | NOT TESTED |
| 327 | src/components/customer-pages.tsx#L287 | a |  | NOT TESTED |
| 328 | src/components/customer-pages.tsx#L292 | button |  | NOT TESTED |
| 329 | src/components/customer-pages.tsx#L292 | button |  | NOT TESTED |
| 330 | src/components/customer-pages.tsx#L309 | button |  | NOT TESTED |
| 331 | src/components/customer-pages.tsx#L324 | button |  | NOT TESTED |
| 332 | src/components/customer-pages.tsx#L324 | button |  | NOT TESTED |
| 333 | src/components/customer-pages.tsx#L324 | a |  | NOT TESTED |
| 334 | src/components/customer-pages.tsx#L324 | table | "أصناف الفاتورة" | NOT TESTED |
| 335 | src/components/finance-statements-panel.tsx#L140 | button | "button" | NOT TESTED |
| 336 | src/components/finance-statements-panel.tsx#L162 | input | "date" | NOT TESTED |
| 337 | src/components/finance-statements-panel.tsx#L166 | input | "date" | NOT TESTED |
| 338 | src/components/finance-statements-panel.tsx#L168 | button | "button" | NOT TESTED |
| 339 | src/components/finance-statements-panel.tsx#L196 | table |  | NOT TESTED |
| 340 | src/components/finance-statements-panel.tsx#L235 | table |  | NOT TESTED |
| 341 | src/components/finance-statements-panel.tsx#L269 | table |  | NOT TESTED |
| 342 | src/components/finance-statements-panel.tsx#L316 | table |  | NOT TESTED |
| 343 | src/components/finance-statements-panel.tsx#L355 | table |  | NOT TESTED |
| 344 | src/components/finance-statements-panel.tsx#L389 | button | "button" | NOT TESTED |
| 345 | src/components/finance-statements-panel.tsx#L392 | button | "button" | NOT TESTED |
| 346 | src/components/glassy-auth-form.tsx#L419 | button | "button" | NOT TESTED |
| 347 | src/components/glassy-auth-form.tsx#L488 | button | "button" | NOT TESTED |
| 348 | src/components/glassy-auth-form.tsx#L504 | button | "button" | NOT TESTED |
| 349 | src/components/glassy-auth-form.tsx#L513 | button | "button" | NOT TESTED |
| 350 | src/components/glassy-auth-form.tsx#L532 | form |  | NOT TESTED |
| 351 | src/components/glassy-auth-form.tsx#L537 | input | "email" | NOT TESTED |
| 352 | src/components/glassy-auth-form.tsx#L552 | button | "submit" | NOT TESTED |
| 353 | src/components/glassy-auth-form.tsx#L558 | form |  | NOT TESTED |
| 354 | src/components/glassy-auth-form.tsx#L562 | input | "text" | NOT TESTED |
| 355 | src/components/glassy-auth-form.tsx#L581 | input | "password" | NOT TESTED |
| 356 | src/components/glassy-auth-form.tsx#L597 | input | "password" | NOT TESTED |
| 357 | src/components/glassy-auth-form.tsx#L611 | button | "submit" | NOT TESTED |
| 358 | src/components/glassy-auth-form.tsx#L618 | button | "button" | NOT TESTED |
| 359 | src/components/glassy-auth-form.tsx#L622 | button | "button" | NOT TESTED |
| 360 | src/components/glassy-auth-form.tsx#L628 | form |  | NOT TESTED |
| 361 | src/components/glassy-auth-form.tsx#L631 | input | "text" | NOT TESTED |
| 362 | src/components/glassy-auth-form.tsx#L645 | input | "password" | NOT TESTED |
| 363 | src/components/glassy-auth-form.tsx#L661 | input | "password" | NOT TESTED |
| 364 | src/components/glassy-auth-form.tsx#L676 | input | "password" | NOT TESTED |
| 365 | src/components/glassy-auth-form.tsx#L689 | button | "submit" | NOT TESTED |
| 366 | src/components/glassy-auth-form.tsx#L698 | form |  | NOT TESTED |
| 367 | src/components/glassy-auth-form.tsx#L706 | input | "text" | NOT TESTED |
| 368 | src/components/glassy-auth-form.tsx#L727 | input | "email" | NOT TESTED |
| 369 | src/components/glassy-auth-form.tsx#L750 | input | {showSignupPassword ? 'text' : 'password'} | NOT TESTED |
| 370 | src/components/glassy-auth-form.tsx#L763 | button | "button" | NOT TESTED |
| 371 | src/components/glassy-auth-form.tsx#L781 | input | {showConfirmPassword ? 'text' : 'password'} | NOT TESTED |
| 372 | src/components/glassy-auth-form.tsx#L792 | button | "button" | NOT TESTED |
| 373 | src/components/glassy-auth-form.tsx#L809 | input | "checkbox" | NOT TESTED |
| 374 | src/components/glassy-auth-form.tsx#L824 | button | "submit" | NOT TESTED |
| 375 | src/components/glassy-auth-form.tsx#L840 | form |  | NOT TESTED |
| 376 | src/components/glassy-auth-form.tsx#L848 | input | "text" | NOT TESTED |
| 377 | src/components/glassy-auth-form.tsx#L869 | input | {showLoginPassword ? 'text' : 'password'} | NOT TESTED |
| 378 | src/components/glassy-auth-form.tsx#L880 | button | "button" | NOT TESTED |
| 379 | src/components/glassy-auth-form.tsx#L894 | button | "button" | NOT TESTED |
| 380 | src/components/glassy-auth-form.tsx#L912 | button | "submit" | NOT TESTED |
| 381 | src/components/glassy-auth-form.tsx#L943 | button | "button" | NOT TESTED |
| 382 | src/components/glassy-auth-form.tsx#L959 | button | "button" | NOT TESTED |
| 383 | src/components/last-sale-toast.tsx#L108 | button | "button" | NOT TESTED |
| 384 | src/components/last-sale-toast.tsx#L137 | button | "button" | NOT TESTED |
| 385 | src/components/last-sale-toast.tsx#L146 | button | "button" | NOT TESTED |
| 386 | src/components/loading-screen.tsx#L184 | button | "button" | NOT TESTED |
| 387 | src/components/mobile-barcode-scanner.tsx#L182 | button | "button" | NOT TESTED |
| 388 | src/components/mobile-barcode-scanner.tsx#L198 | button | "button" | NOT TESTED |
| 389 | src/components/prelogin-license.tsx#L234 | button | "button" | NOT TESTED |
| 390 | src/components/prelogin-license.tsx#L287 | a |  | NOT TESTED |
| 391 | src/components/prelogin-license.tsx#L357 | button | "button" | NOT TESTED |
| 392 | src/components/prelogin-license.tsx#L396 | form |  | NOT TESTED |
| 393 | src/components/prelogin-license.tsx#L402 | textarea |  | NOT TESTED |
| 394 | src/components/prelogin-license.tsx#L431 | a |  | NOT TESTED |
| 395 | src/components/product-lifecycle-dialog.tsx#L42 | dialog |  | NOT TESTED |
| 396 | src/components/product-lifecycle-dialog.tsx#L43 | button | "button" | NOT TESTED |
| 397 | src/components/product-lifecycle-dialog.tsx#L52 | button | "button" | NOT TESTED |
| 398 | src/components/product-lifecycle-dialog.tsx#L52 | button | "button" | NOT TESTED |
| 399 | src/components/product-lifecycle-dialog.tsx#L52 | button | "button" | NOT TESTED |
| 400 | src/components/reservation-confirmation.tsx#L41 | input | "text" | NOT TESTED |
| 401 | src/components/reservation-confirmation.tsx#L57 | button | "button" | NOT TESTED |
| 402 | src/components/reservation-confirmation.tsx#L61 | a |  | NOT TESTED |
| 403 | src/components/server-account.tsx#L256 | button | "button" | NOT TESTED |
| 404 | src/components/server-account.tsx#L307 | input | "file" | NOT TESTED |
| 405 | src/components/server-account.tsx#L310 | button | "button" | NOT TESTED |
| 406 | src/components/server-account.tsx#L449 | button | "button" | NOT TESTED |
| 407 | src/components/server-account.tsx#L498 | form |  | NOT TESTED |
| 408 | src/components/server-account.tsx#L522 | input | {key.includes('Password') ? (showPasswords ? 'text' : 'password') : key === 'email' ? 'email' : | NOT TESTED |
| 409 | src/components/server-account.tsx#L538 | input | "checkbox" | NOT TESTED |
| 410 | src/components/server-account.tsx#L542 | button | "submit" | NOT TESTED |
| 411 | src/components/server-action.tsx#L46 | button | "button" | NOT TESTED |
| 412 | src/components/server-action.tsx#L46 | button | "button" | NOT TESTED |
| 413 | src/components/server-action.tsx#L46 | form |  | NOT TESTED |
| 414 | src/components/server-action.tsx#L46 | input | "checkbox" | NOT TESTED |
| 415 | src/components/server-action.tsx#L46 | select |  | NOT TESTED |
| 416 | src/components/server-action.tsx#L46 | option |  | NOT TESTED |
| 417 | src/components/server-action.tsx#L46 | option |  | NOT TESTED |
| 418 | src/components/server-action.tsx#L46 | option |  | NOT TESTED |
| 419 | src/components/server-action.tsx#L46 | input | {field.type === 'number' ? 'number' : field.type === 'date' ? 'date' : field.type === 'datetime | NOT TESTED |
| 420 | src/components/server-action.tsx#L46 | button |  | NOT TESTED |
| 421 | src/components/server-backup.tsx#L82 | button | "button" | NOT TESTED |
| 422 | src/components/server-backup.tsx#L103 | button |  | NOT TESTED |
| 423 | src/components/server-backup.tsx#L134 | button |  | NOT TESTED |
| 424 | src/components/server-dashboard.tsx#L163 | button | "button" | NOT TESTED |
| 425 | src/components/server-dashboard.tsx#L163 | button | "button" | NOT TESTED |
| 426 | src/components/server-dashboard.tsx#L165 | button | "button" | NOT TESTED |
| 427 | src/components/server-dashboard.tsx#L169 | button | "button" | NOT TESTED |
| 428 | src/components/server-dashboard.tsx#L170 | button | "button" | NOT TESTED |
| 429 | src/components/server-dashboard.tsx#L171 | button | "button" | NOT TESTED |
| 430 | src/components/server-dashboard.tsx#L172 | button | "button" | NOT TESTED |
| 431 | src/components/server-dashboard.tsx#L177 | button | "button" | NOT TESTED |
| 432 | src/components/server-dashboard.tsx#L182 | button | "button" | NOT TESTED |
| 433 | src/components/server-dashboard.tsx#L186 | button | "button" | NOT TESTED |
| 434 | src/components/server-dashboard.tsx#L192 | button | "button" | NOT TESTED |
| 435 | src/components/server-dashboard.tsx#L193 | table |  | NOT TESTED |
| 436 | src/components/server-inventory.tsx#L43 | button |  | NOT TESTED |
| 437 | src/components/server-inventory.tsx#L43 | button |  | NOT TESTED |
| 438 | src/components/server-inventory.tsx#L45 | select |  | NOT TESTED |
| 439 | src/components/server-inventory.tsx#L45 | option |  | NOT TESTED |
| 440 | src/components/server-inventory.tsx#L45 | input | "search" | NOT TESTED |
| 441 | src/components/server-inventory.tsx#L45 | input | "checkbox" | NOT TESTED |
| 442 | src/components/server-inventory.tsx#L47 | form |  | NOT TESTED |
| 443 | src/components/server-inventory.tsx#L48 | input | "number" | NOT TESTED |
| 444 | src/components/server-inventory.tsx#L48 | input | "number" | NOT TESTED |
| 445 | src/components/server-inventory.tsx#L48 | input |  | NOT TESTED |
| 446 | src/components/server-inventory.tsx#L48 | input | "date" | NOT TESTED |
| 447 | src/components/server-inventory.tsx#L49 | select |  | NOT TESTED |
| 448 | src/components/server-inventory.tsx#L49 | option |  | NOT TESTED |
| 449 | src/components/server-inventory.tsx#L49 | option |  | NOT TESTED |
| 450 | src/components/server-inventory.tsx#L50 | input | "number" | NOT TESTED |
| 451 | src/components/server-inventory.tsx#L51 | input | "number" | NOT TESTED |
| 452 | src/components/server-inventory.tsx#L52 | select |  | NOT TESTED |
| 453 | src/components/server-inventory.tsx#L52 | option |  | NOT TESTED |
| 454 | src/components/server-inventory.tsx#L52 | option |  | NOT TESTED |
| 455 | src/components/server-inventory.tsx#L53 | input |  | NOT TESTED |
| 456 | src/components/server-inventory.tsx#L53 | input | "date" | NOT TESTED |
| 457 | src/components/server-inventory.tsx#L55 | textarea |  | NOT TESTED |
| 458 | src/components/server-inventory.tsx#L56 | button |  | NOT TESTED |
| 459 | src/components/server-inventory.tsx#L56 | button | "button" | NOT TESTED |
| 460 | src/components/server-inventory.tsx#L56 | button | "button" | NOT TESTED |
| 461 | src/components/server-inventory.tsx#L57 | button |  | NOT TESTED |
| 462 | src/components/server-inventory.tsx#L58 | table |  | NOT TESTED |
| 463 | src/components/server-inventory.tsx#L58 | button |  | NOT TESTED |
| 464 | src/components/server-inventory.tsx#L58 | button |  | NOT TESTED |
| 465 | src/components/server-inventory.tsx#L58 | button |  | NOT TESTED |
| 466 | src/components/server-inventory.tsx#L58 | table |  | NOT TESTED |
| 467 | src/components/server-inventory.tsx#L58 | button |  | NOT TESTED |
| 468 | src/components/server-inventory.tsx#L58 | table |  | NOT TESTED |
| 469 | src/components/server-invoice.tsx#L178 | button | "button" | NOT TESTED |
| 470 | src/components/server-invoice.tsx#L188 | button | "button" | NOT TESTED |
| 471 | src/components/server-invoice.tsx#L202 | button | "button" | NOT TESTED |
| 472 | src/components/server-invoice.tsx#L213 | button | "button" | NOT TESTED |
| 473 | src/components/server-invoice.tsx#L224 | button | "button" | NOT TESTED |
| 474 | src/components/server-invoice.tsx#L236 | button | "button" | NOT TESTED |
| 475 | src/components/server-invoice.tsx#L259 | button | "button" | NOT TESTED |
| 476 | src/components/server-invoice.tsx#L317 | table |  | NOT TESTED |
| 477 | src/components/server-invoice.tsx#L463 | table |  | NOT TESTED |
| 478 | src/components/server-labels.tsx#L44 | form |  | NOT TESTED |
| 479 | src/components/server-labels.tsx#L48 | select |  | NOT TESTED |
| 480 | src/components/server-labels.tsx#L48 | option |  | NOT TESTED |
| 481 | src/components/server-labels.tsx#L49 | input | "number" | NOT TESTED |
| 482 | src/components/server-labels.tsx#L50 | select |  | NOT TESTED |
| 483 | src/components/server-labels.tsx#L50 | option |  | NOT TESTED |
| 484 | src/components/server-labels.tsx#L50 | option |  | NOT TESTED |
| 485 | src/components/server-labels.tsx#L53 | button | "submit" | NOT TESTED |
| 486 | src/components/server-labels.tsx#L53 | button | "button" | NOT TESTED |
| 487 | src/components/server-module.tsx#L21 | select |  | NOT TESTED |
| 488 | src/components/server-module.tsx#L21 | option |  | NOT TESTED |
| 489 | src/components/server-module.tsx#L21 | option |  | NOT TESTED |
| 490 | src/components/server-module.tsx#L21 | button |  | NOT TESTED |
| 491 | src/components/server-module.tsx#L21 | button | "button" | NOT TESTED |
| 492 | src/components/server-module.tsx#L28 | button |  | NOT TESTED |
| 493 | src/components/server-online.tsx#L113 | button |  | NOT TESTED |
| 494 | src/components/server-online.tsx#L113 | button |  | NOT TESTED |
| 495 | src/components/server-online.tsx#L113 | button |  | NOT TESTED |
| 496 | src/components/server-online.tsx#L113 | button |  | NOT TESTED |
| 497 | src/components/server-online.tsx#L113 | button |  | NOT TESTED |
| 498 | src/components/server-online.tsx#L120 | a |  | NOT TESTED |
| 499 | src/components/server-online.tsx#L120 | a |  | NOT TESTED |
| 500 | src/components/server-online.tsx#L120 | button |  | NOT TESTED |
| 501 | src/components/server-online.tsx#L120 | button |  | NOT TESTED |
| 502 | src/components/server-online.tsx#L121 | button |  | NOT TESTED |
| 503 | src/components/server-online.tsx#L121 | select | {t('كل أدوات الأونلاين','All online tools')} | NOT TESTED |
| 504 | src/components/server-online.tsx#L121 | option |  | NOT TESTED |
| 505 | src/components/server-online.tsx#L122 | a |  | NOT TESTED |
| 506 | src/components/server-online.tsx#L124 | form |  | NOT TESTED |
| 507 | src/components/server-online.tsx#L125 | input |  | NOT TESTED |
| 508 | src/components/server-online.tsx#L125 | input | "tel" | NOT TESTED |
| 509 | src/components/server-online.tsx#L125 | input | "checkbox" | NOT TESTED |
| 510 | src/components/server-online.tsx#L126 | select |  | NOT TESTED |
| 511 | src/components/server-online.tsx#L126 | option |  | NOT TESTED |
| 512 | src/components/server-online.tsx#L126 | select |  | NOT TESTED |
| 513 | src/components/server-online.tsx#L126 | option |  | NOT TESTED |
| 514 | src/components/server-online.tsx#L126 | option |  | NOT TESTED |
| 515 | src/components/server-online.tsx#L127 | input |  | NOT TESTED |
| 516 | src/components/server-online.tsx#L127 | input | "number" | NOT TESTED |
| 517 | src/components/server-online.tsx#L128 | input |  | NOT TESTED |
| 518 | src/components/server-online.tsx#L128 | input |  | NOT TESTED |
| 519 | src/components/server-online.tsx#L129 | select |  | NOT TESTED |
| 520 | src/components/server-online.tsx#L129 | option |  | NOT TESTED |
| 521 | src/components/server-online.tsx#L129 | option |  | NOT TESTED |
| 522 | src/components/server-online.tsx#L129 | input | "number" | NOT TESTED |
| 523 | src/components/server-online.tsx#L129 | button | "button" | NOT TESTED |
| 524 | src/components/server-online.tsx#L129 | button | "button" | NOT TESTED |
| 525 | src/components/server-online.tsx#L129 | textarea |  | NOT TESTED |
| 526 | src/components/server-online.tsx#L129 | button |  | NOT TESTED |
| 527 | src/components/server-online.tsx#L129 | button | "button" | NOT TESTED |
| 528 | src/components/server-online.tsx#L130 | button | "button" | NOT TESTED |
| 529 | src/components/server-online.tsx#L130 | form |  | NOT TESTED |
| 530 | src/components/server-online.tsx#L130 | input |  | NOT TESTED |
| 531 | src/components/server-online.tsx#L131 | select |  | NOT TESTED |
| 532 | src/components/server-online.tsx#L131 | option |  | NOT TESTED |
| 533 | src/components/server-online.tsx#L131 | option |  | NOT TESTED |
| 534 | src/components/server-online.tsx#L132 | select |  | NOT TESTED |
| 535 | src/components/server-online.tsx#L132 | option |  | NOT TESTED |
| 536 | src/components/server-online.tsx#L132 | option |  | NOT TESTED |
| 537 | src/components/server-online.tsx#L133 | select |  | NOT TESTED |
| 538 | src/components/server-online.tsx#L133 | option |  | NOT TESTED |
| 539 | src/components/server-online.tsx#L134 | input |  | NOT TESTED |
| 540 | src/components/server-online.tsx#L135 | button |  | NOT TESTED |
| 541 | src/components/server-online.tsx#L135 | button | "button" | NOT TESTED |
| 542 | src/components/server-online.tsx#L136 | button |  | NOT TESTED |
| 543 | src/components/server-online.tsx#L136 | input | "file" | NOT TESTED |
| 544 | src/components/server-online.tsx#L136 | table |  | NOT TESTED |
| 545 | src/components/server-online.tsx#L136 | button |  | NOT TESTED |
| 546 | src/components/server-online.tsx#L137 | button |  | NOT TESTED |
| 547 | src/components/server-online.tsx#L137 | form |  | NOT TESTED |
| 548 | src/components/server-online.tsx#L137 | input |  | NOT TESTED |
| 549 | src/components/server-online.tsx#L137 | input |  | NOT TESTED |
| 550 | src/components/server-online.tsx#L137 | select |  | NOT TESTED |
| 551 | src/components/server-online.tsx#L137 | option |  | NOT TESTED |
| 552 | src/components/server-online.tsx#L137 | select |  | NOT TESTED |
| 553 | src/components/server-online.tsx#L137 | option |  | NOT TESTED |
| 554 | src/components/server-online.tsx#L137 | option |  | NOT TESTED |
| 555 | src/components/server-online.tsx#L137 | button |  | NOT TESTED |
| 556 | src/components/server-online.tsx#L137 | button | "button" | NOT TESTED |
| 557 | src/components/server-online.tsx#L137 | table |  | NOT TESTED |
| 558 | src/components/server-online.tsx#L137 | button |  | NOT TESTED |
| 559 | src/components/server-online.tsx#L138 | form |  | NOT TESTED |
| 560 | src/components/server-online.tsx#L138 | select |  | NOT TESTED |
| 561 | src/components/server-online.tsx#L138 | option |  | NOT TESTED |
| 562 | src/components/server-online.tsx#L138 | option |  | NOT TESTED |
| 563 | src/components/server-online.tsx#L138 | select |  | NOT TESTED |
| 564 | src/components/server-online.tsx#L138 | option |  | NOT TESTED |
| 565 | src/components/server-online.tsx#L138 | input | "number" | NOT TESTED |
| 566 | src/components/server-online.tsx#L138 | input |  | NOT TESTED |
| 567 | src/components/server-online.tsx#L138 | button |  | NOT TESTED |
| 568 | src/components/server-online.tsx#L138 | table |  | NOT TESTED |
| 569 | src/components/server-online.tsx#L139 | form |  | NOT TESTED |
| 570 | src/components/server-online.tsx#L139 | input | {t('باركود الطلب','Order barcode')} | NOT TESTED |
| 571 | src/components/server-online.tsx#L139 | button |  | NOT TESTED |
| 572 | src/components/server-online.tsx#L140 | select | {t('تصفية المندوب','Courier filter')} | NOT TESTED |
| 573 | src/components/server-online.tsx#L140 | option |  | NOT TESTED |
| 574 | src/components/server-online.tsx#L140 | option |  | NOT TESTED |
| 575 | src/components/server-online.tsx#L140 | button |  | NOT TESTED |
| 576 | src/components/server-online.tsx#L141 | input | "search" | NOT TESTED |
| 577 | src/components/server-online.tsx#L141 | select |  | NOT TESTED |
| 578 | src/components/server-online.tsx#L141 | option |  | NOT TESTED |
| 579 | src/components/server-online.tsx#L141 | option |  | NOT TESTED |
| 580 | src/components/server-online.tsx#L141 | select |  | NOT TESTED |
| 581 | src/components/server-online.tsx#L141 | option |  | NOT TESTED |
| 582 | src/components/server-online.tsx#L141 | option |  | NOT TESTED |
| 583 | src/components/server-online.tsx#L141 | button |  | NOT TESTED |
| 584 | src/components/server-online.tsx#L142 | button | "button" | NOT TESTED |
| 585 | src/components/server-online.tsx#L142 | table |  | NOT TESTED |
| 586 | src/components/server-online.tsx#L143 | button |  | NOT TESTED |
| 587 | src/components/server-online.tsx#L143 | button |  | NOT TESTED |
| 588 | src/components/server-online.tsx#L144 | table |  | NOT TESTED |
| 589 | src/components/server-online.tsx#L145 | button | "button" | NOT TESTED |
| 590 | src/components/server-online.tsx#L145 | button | "button" | NOT TESTED |
| 591 | src/components/server-online.tsx#L146 | button | "button" | NOT TESTED |
| 592 | src/components/server-online.tsx#L146 | table |  | NOT TESTED |
| 593 | src/components/server-online.tsx#L147 | button |  | NOT TESTED |
| 594 | src/components/server-online.tsx#L147 | button |  | NOT TESTED |
| 595 | src/components/server-online.tsx#L147 | table |  | NOT TESTED |
| 596 | src/components/server-product-import.tsx#L9 | select |  | NOT TESTED |
| 597 | src/components/server-product-import.tsx#L9 | option |  | NOT TESTED |
| 598 | src/components/server-product-import.tsx#L9 | input | "file" | NOT TESTED |
| 599 | src/components/server-product-import.tsx#L9 | button |  | NOT TESTED |
| 600 | src/components/server-product-import.tsx#L9 | button |  | NOT TESTED |
| 601 | src/components/server-product-import.tsx#L9 | table |  | NOT TESTED |
| 602 | src/components/server-products.tsx#L165 | input | {type} | NOT TESTED |
| 603 | src/components/server-products.tsx#L166 | select |  | NOT TESTED |
| 604 | src/components/server-products.tsx#L166 | option |  | NOT TESTED |
| 605 | src/components/server-products.tsx#L166 | option |  | NOT TESTED |
| 606 | src/components/server-products.tsx#L175 | a |  | NOT TESTED |
| 607 | src/components/server-products.tsx#L175 | button |  | NOT TESTED |
| 608 | src/components/server-products.tsx#L175 | button |  | NOT TESTED |
| 609 | src/components/server-products.tsx#L175 | button |  | NOT TESTED |
| 610 | src/components/server-products.tsx#L175 | button |  | NOT TESTED |
| 611 | src/components/server-products.tsx#L178 | form |  | NOT TESTED |
| 612 | src/components/server-products.tsx#L184 | input |  | NOT TESTED |
| 613 | src/components/server-products.tsx#L185 | input |  | NOT TESTED |
| 614 | src/components/server-products.tsx#L186 | input |  | NOT TESTED |
| 615 | src/components/server-products.tsx#L187 | select |  | NOT TESTED |
| 616 | src/components/server-products.tsx#L187 | option |  | NOT TESTED |
| 617 | src/components/server-products.tsx#L187 | option |  | NOT TESTED |
| 618 | src/components/server-products.tsx#L188 | input | "number" | NOT TESTED |
| 619 | src/components/server-products.tsx#L189 | input | "number" | NOT TESTED |
| 620 | src/components/server-products.tsx#L192 | textarea |  | NOT TESTED |
| 621 | src/components/server-products.tsx#L195 | input |  | NOT TESTED |
| 622 | src/components/server-products.tsx#L195 | input |  | NOT TESTED |
| 623 | src/components/server-products.tsx#L195 | button | "button" | NOT TESTED |
| 624 | src/components/server-products.tsx#L196 | button | "button" | NOT TESTED |
| 625 | src/components/server-products.tsx#L201 | input | "file" | NOT TESTED |
| 626 | src/components/server-products.tsx#L201 | button | "button" | NOT TESTED |
| 627 | src/components/server-products.tsx#L204 | select |  | NOT TESTED |
| 628 | src/components/server-products.tsx#L204 | option |  | NOT TESTED |
| 629 | src/components/server-products.tsx#L204 | option |  | NOT TESTED |
| 630 | src/components/server-products.tsx#L204 | option |  | NOT TESTED |
| 631 | src/components/server-products.tsx#L205 | input |  | NOT TESTED |
| 632 | src/components/server-products.tsx#L206 | input | "number" | NOT TESTED |
| 633 | src/components/server-products.tsx#L206 | input | "number" | NOT TESTED |
| 634 | src/components/server-products.tsx#L206 | input |  | NOT TESTED |
| 635 | src/components/server-products.tsx#L209 | input | "checkbox" | NOT TESTED |
| 636 | src/components/server-products.tsx#L212 | select |  | NOT TESTED |
| 637 | src/components/server-products.tsx#L212 | option |  | NOT TESTED |
| 638 | src/components/server-products.tsx#L212 | option |  | NOT TESTED |
| 639 | src/components/server-products.tsx#L213 | input | "number" | NOT TESTED |
| 640 | src/components/server-products.tsx#L215 | button | "button" | NOT TESTED |
| 641 | src/components/server-products.tsx#L217 | button | "button" | NOT TESTED |
| 642 | src/components/server-products.tsx#L221 | input | "checkbox" | NOT TESTED |
| 643 | src/components/server-products.tsx#L222 | select |  | NOT TESTED |
| 644 | src/components/server-products.tsx#L222 | option |  | NOT TESTED |
| 645 | src/components/server-products.tsx#L227 | select |  | NOT TESTED |
| 646 | src/components/server-products.tsx#L227 | option |  | NOT TESTED |
| 647 | src/components/server-products.tsx#L235 | input | "checkbox" | NOT TESTED |
| 648 | src/components/server-products.tsx#L235 | input | "checkbox" | NOT TESTED |
| 649 | src/components/server-products.tsx#L236 | select |  | NOT TESTED |
| 650 | src/components/server-products.tsx#L236 | option |  | NOT TESTED |
| 651 | src/components/server-products.tsx#L238 | button |  | NOT TESTED |
| 652 | src/components/server-products.tsx#L238 | button | "button" | NOT TESTED |
| 653 | src/components/server-products.tsx#L240 | input | {t('بحث عن منتج','Search products')} | NOT TESTED |
| 654 | src/components/server-products.tsx#L240 | select | {t('فلتر المنتجات','Product filter')} | NOT TESTED |
| 655 | src/components/server-products.tsx#L240 | option |  | NOT TESTED |
| 656 | src/components/server-products.tsx#L240 | option |  | NOT TESTED |
| 657 | src/components/server-products.tsx#L240 | option |  | NOT TESTED |
| 658 | src/components/server-products.tsx#L240 | option |  | NOT TESTED |
| 659 | src/components/server-products.tsx#L240 | button |  | NOT TESTED |
| 660 | src/components/server-products.tsx#L241 | table |  | NOT TESTED |
| 661 | src/components/server-products.tsx#L241 | button |  | NOT TESTED |
| 662 | src/components/server-products.tsx#L241 | button |  | NOT TESTED |
| 663 | src/components/server-products.tsx#L241 | button | {t('حذف المنتج','Delete product')+' '+product.name} | NOT TESTED |
| 664 | src/components/server-purchases.tsx#L36 | button |  | NOT TESTED |
| 665 | src/components/server-purchases.tsx#L36 | form |  | NOT TESTED |
| 666 | src/components/server-purchases.tsx#L36 | select |  | NOT TESTED |
| 667 | src/components/server-purchases.tsx#L36 | option |  | NOT TESTED |
| 668 | src/components/server-purchases.tsx#L36 | option |  | NOT TESTED |
| 669 | src/components/server-purchases.tsx#L36 | select |  | NOT TESTED |
| 670 | src/components/server-purchases.tsx#L36 | option |  | NOT TESTED |
| 671 | src/components/server-purchases.tsx#L36 | select |  | NOT TESTED |
| 672 | src/components/server-purchases.tsx#L36 | option |  | NOT TESTED |
| 673 | src/components/server-purchases.tsx#L36 | select |  | NOT TESTED |
| 674 | src/components/server-purchases.tsx#L36 | option |  | NOT TESTED |
| 675 | src/components/server-purchases.tsx#L36 | input | "number" | NOT TESTED |
| 676 | src/components/server-purchases.tsx#L36 | button | "button" | NOT TESTED |
| 677 | src/components/server-purchases.tsx#L36 | button | "button" | NOT TESTED |
| 678 | src/components/server-purchases.tsx#L36 | button |  | NOT TESTED |
| 679 | src/components/server-purchases.tsx#L37 | form |  | NOT TESTED |
| 680 | src/components/server-purchases.tsx#L37 | input | "number" | NOT TESTED |
| 681 | src/components/server-purchases.tsx#L37 | input |  | NOT TESTED |
| 682 | src/components/server-purchases.tsx#L37 | input | "date" | NOT TESTED |
| 683 | src/components/server-purchases.tsx#L37 | button |  | NOT TESTED |
| 684 | src/components/server-purchases.tsx#L37 | button | "button" | NOT TESTED |
| 685 | src/components/server-purchases.tsx#L38 | button |  | NOT TESTED |
| 686 | src/components/server-purchases.tsx#L38 | button |  | NOT TESTED |
| 687 | src/components/server-purchases.tsx#L38 | button |  | NOT TESTED |
| 688 | src/components/server-purchases.tsx#L38 | button |  | NOT TESTED |
| 689 | src/components/server-settings.tsx#L147 | input | "checkbox" | NOT TESTED |
| 690 | src/components/server-settings.tsx#L151 | select |  | NOT TESTED |
| 691 | src/components/server-settings.tsx#L152 | option |  | NOT TESTED |
| 692 | src/components/server-settings.tsx#L153 | option |  | NOT TESTED |
| 693 | src/components/server-settings.tsx#L154 | option |  | NOT TESTED |
| 694 | src/components/server-settings.tsx#L158 | textarea |  | NOT TESTED |
| 695 | src/components/server-settings.tsx#L160 | input | {field.kind === 'number' ? 'number' : field.kind} | NOT TESTED |
| 696 | src/components/server-settings.tsx#L188 | button | "button" | NOT TESTED |
| 697 | src/components/server-settings.tsx#L190 | form |  | NOT TESTED |
| 698 | src/components/server-settings.tsx#L215 | button | "button" | NOT TESTED |
| 699 | src/components/server-settings.tsx#L216 | button |  | NOT TESTED |
| 700 | src/components/server-shifts.tsx#L192 | form |  | NOT TESTED |
| 701 | src/components/server-shifts.tsx#L197 | select |  | NOT TESTED |
| 702 | src/components/server-shifts.tsx#L198 | option |  | NOT TESTED |
| 703 | src/components/server-shifts.tsx#L199 | option |  | NOT TESTED |
| 704 | src/components/server-shifts.tsx#L204 | input | "number" | NOT TESTED |
| 705 | src/components/server-shifts.tsx#L208 | input |  | NOT TESTED |
| 706 | src/components/server-shifts.tsx#L212 | button |  | NOT TESTED |
| 707 | src/components/server-shifts.tsx#L218 | form |  | NOT TESTED |
| 708 | src/components/server-shifts.tsx#L223 | select |  | NOT TESTED |
| 709 | src/components/server-shifts.tsx#L228 | option |  | NOT TESTED |
| 710 | src/components/server-shifts.tsx#L233 | select |  | NOT TESTED |
| 711 | src/components/server-shifts.tsx#L234 | option |  | NOT TESTED |
| 712 | src/components/server-shifts.tsx#L235 | option |  | NOT TESTED |
| 713 | src/components/server-shifts.tsx#L240 | input | "number" | NOT TESTED |
| 714 | src/components/server-shifts.tsx#L244 | button |  | NOT TESTED |
| 715 | src/components/server-shifts.tsx#L263 | form |  | NOT TESTED |
| 716 | src/components/server-shifts.tsx#L273 | input | "number" | NOT TESTED |
| 717 | src/components/server-shifts.tsx#L277 | input |  | NOT TESTED |
| 718 | src/components/server-shifts.tsx#L281 | input |  | NOT TESTED |
| 719 | src/components/server-shifts.tsx#L285 | input |  | NOT TESTED |
| 720 | src/components/server-shifts.tsx#L289 | input | "checkbox" | NOT TESTED |
| 721 | src/components/server-shifts.tsx#L304 | button | "submit" | NOT TESTED |
| 722 | src/components/server-shifts.tsx#L309 | button | "submit" | NOT TESTED |
| 723 | src/components/server-shifts.tsx#L312 | button | "button" | NOT TESTED |
| 724 | src/components/server-shifts.tsx#L329 | button |  | NOT TESTED |
| 725 | src/components/server-shifts.tsx#L353 | button | "button" | NOT TESTED |
| 726 | src/components/server-shifts.tsx#L389 | select |  | NOT TESTED |
| 727 | src/components/server-shifts.tsx#L390 | option |  | NOT TESTED |
| 728 | src/components/server-shifts.tsx#L414 | table |  | NOT TESTED |
| 729 | src/components/server-shifts.tsx#L431 | button |  | NOT TESTED |
| 730 | src/components/server-transfers.tsx#L79 | button |  | NOT TESTED |
| 731 | src/components/server-transfers.tsx#L79 | button |  | NOT TESTED |
| 732 | src/components/server-transfers.tsx#L80 | button |  | NOT TESTED |
| 733 | src/components/server-transfers.tsx#L82 | form |  | NOT TESTED |
| 734 | src/components/server-transfers.tsx#L83 | select |  | NOT TESTED |
| 735 | src/components/server-transfers.tsx#L83 | option |  | NOT TESTED |
| 736 | src/components/server-transfers.tsx#L84 | select |  | NOT TESTED |
| 737 | src/components/server-transfers.tsx#L84 | option |  | NOT TESTED |
| 738 | src/components/server-transfers.tsx#L84 | option |  | NOT TESTED |
| 739 | src/components/server-transfers.tsx#L86 | select |  | NOT TESTED |
| 740 | src/components/server-transfers.tsx#L86 | option |  | NOT TESTED |
| 741 | src/components/server-transfers.tsx#L86 | option |  | NOT TESTED |
| 742 | src/components/server-transfers.tsx#L87 | input | "number" | NOT TESTED |
| 743 | src/components/server-transfers.tsx#L88 | button | "button" | NOT TESTED |
| 744 | src/components/server-transfers.tsx#L89 | button | "button" | NOT TESTED |
| 745 | src/components/server-transfers.tsx#L89 | textarea |  | NOT TESTED |
| 746 | src/components/server-transfers.tsx#L89 | button |  | NOT TESTED |
| 747 | src/components/server-transfers.tsx#L89 | button | "button" | NOT TESTED |
| 748 | src/components/server-transfers.tsx#L90 | input | "search" | NOT TESTED |
| 749 | src/components/server-transfers.tsx#L90 | select |  | NOT TESTED |
| 750 | src/components/server-transfers.tsx#L90 | option |  | NOT TESTED |
| 751 | src/components/server-transfers.tsx#L90 | option |  | NOT TESTED |
| 752 | src/components/server-transfers.tsx#L91 | table |  | NOT TESTED |
| 753 | src/components/server-transfers.tsx#L91 | details |  | NOT TESTED |
| 754 | src/components/server-transfers.tsx#L91 | summary |  | NOT TESTED |
| 755 | src/components/server-transfers.tsx#L91 | button |  | NOT TESTED |
| 756 | src/components/server-transfers.tsx#L91 | button | "button" | NOT TESTED |
| 757 | src/components/server-workspace.tsx#L89 | details |  | NOT TESTED |
| 758 | src/components/server-workspace.tsx#L90 | summary |  | NOT TESTED |
| 759 | src/components/server-workspace.tsx#L150 | button |  | NOT TESTED |
| 760 | src/components/server-workspace.tsx#L150 | button |  | NOT TESTED |
| 761 | src/components/server-workspace.tsx#L150 | button |  | NOT TESTED |
| 762 | src/components/server-workspace.tsx#L152 | form |  | NOT TESTED |
| 763 | src/components/server-workspace.tsx#L152 | input | "checkbox" | NOT TESTED |
| 764 | src/components/server-workspace.tsx#L152 | select |  | NOT TESTED |
| 765 | src/components/server-workspace.tsx#L152 | option |  | NOT TESTED |
| 766 | src/components/server-workspace.tsx#L152 | option |  | NOT TESTED |
| 767 | src/components/server-workspace.tsx#L152 | option |  | NOT TESTED |
| 768 | src/components/server-workspace.tsx#L152 | input | {field.type === 'number' ? 'number' : field.type === 'date' ? 'date' : field.type === 'datetime | NOT TESTED |
| 769 | src/components/server-workspace.tsx#L152 | button |  | NOT TESTED |
| 770 | src/components/server-workspace.tsx#L152 | button | "button" | NOT TESTED |
| 771 | src/components/server-workspace.tsx#L153 | input | "search" | NOT TESTED |
| 772 | src/components/server-workspace.tsx#L153 | button | "button" | NOT TESTED |
| 773 | src/components/server-workspace.tsx#L153 | table |  | NOT TESTED |
| 774 | src/components/server-workspace.tsx#L153 | button |  | NOT TESTED |
| 775 | src/components/server-workspace.tsx#L153 | button |  | NOT TESTED |
| 776 | src/components/server-workspace.tsx#L153 | button |  | NOT TESTED |
| 777 | src/components/server-workspace.tsx#L153 | button |  | NOT TESTED |
| 778 | src/components/server-workspace.tsx#L238 | button |  | NOT TESTED |
| 779 | src/components/server-workspace.tsx#L238 | button |  | NOT TESTED |
| 780 | src/components/server-workspace.tsx#L238 | button |  | NOT TESTED |
| 781 | src/components/server-workspace.tsx#L241 | form |  | NOT TESTED |
| 782 | src/components/server-workspace.tsx#L241 | select |  | NOT TESTED |
| 783 | src/components/server-workspace.tsx#L241 | option |  | NOT TESTED |
| 784 | src/components/server-workspace.tsx#L241 | option |  | NOT TESTED |
| 785 | src/components/server-workspace.tsx#L241 | option |  | NOT TESTED |
| 786 | src/components/server-workspace.tsx#L241 | input | {field.key === 'password' ? 'password' : field.key === 'email' ? 'email' : field.type === 'numb | NOT TESTED |
| 787 | src/components/server-workspace.tsx#L241 | select |  | NOT TESTED |
| 788 | src/components/server-workspace.tsx#L241 | option |  | NOT TESTED |
| 789 | src/components/server-workspace.tsx#L241 | option |  | NOT TESTED |
| 790 | src/components/server-workspace.tsx#L241 | input | "search" | NOT TESTED |
| 791 | src/components/server-workspace.tsx#L241 | button | "button" | NOT TESTED |
| 792 | src/components/server-workspace.tsx#L241 | button | "button" | NOT TESTED |
| 793 | src/components/server-workspace.tsx#L241 | details |  | NOT TESTED |
| 794 | src/components/server-workspace.tsx#L241 | summary |  | NOT TESTED |
| 795 | src/components/server-workspace.tsx#L241 | button | "button" | NOT TESTED |
| 796 | src/components/server-workspace.tsx#L241 | input | "checkbox" | NOT TESTED |
| 797 | src/components/server-workspace.tsx#L241 | button |  | NOT TESTED |
| 798 | src/components/server-workspace.tsx#L241 | button | "button" | NOT TESTED |
| 799 | src/components/server-workspace.tsx#L242 | input |  | NOT TESTED |
| 800 | src/components/server-workspace.tsx#L242 | table |  | NOT TESTED |
| 801 | src/components/server-workspace.tsx#L242 | button |  | NOT TESTED |
| 802 | src/components/server-workspace.tsx#L242 | button |  | NOT TESTED |
| 803 | src/components/server-workspace.tsx#L242 | button |  | NOT TESTED |
| 804 | src/components/server-workspace.tsx#L242 | button |  | NOT TESTED |
| 805 | src/components/server-workspace.tsx#L242 | button |  | NOT TESTED |
| 806 | src/components/server-workspace.tsx#L242 | button |  | NOT TESTED |
| 807 | src/components/server-workspace.tsx#L242 | button |  | NOT TESTED |
| 808 | src/components/server-workspace.tsx#L242 | button |  | NOT TESTED |
| 809 | src/components/server-workspace.tsx#L246 | button | "button" | NOT TESTED |
| 810 | src/components/shift-closure-report.tsx#L36 | button |  | NOT TESTED |
| 811 | src/components/shift-closure-report.tsx#L36 | button |  | NOT TESTED |
| 812 | src/components/shift-closure-report.tsx#L37 | button |  | NOT TESTED |
| 813 | src/components/shift-closure-report.tsx#L61 | table |  | NOT TESTED |
| 814 | src/components/shift-closure-report.tsx#L64 | table |  | NOT TESTED |
| 815 | src/components/support-center.tsx#L173 | button | "button" | NOT TESTED |
| 816 | src/components/support-center.tsx#L175 | button | "button" | NOT TESTED |
| 817 | src/components/support-center.tsx#L176 | button | "button" | NOT TESTED |
| 818 | src/components/support-center.tsx#L185 | form |  | NOT TESTED |
| 819 | src/components/support-center.tsx#L189 | input |  | NOT TESTED |
| 820 | src/components/support-center.tsx#L190 | select |  | NOT TESTED |
| 821 | src/components/support-center.tsx#L190 | option |  | NOT TESTED |
| 822 | src/components/support-center.tsx#L191 | select |  | NOT TESTED |
| 823 | src/components/support-center.tsx#L191 | option |  | NOT TESTED |
| 824 | src/components/support-center.tsx#L192 | select |  | NOT TESTED |
| 825 | src/components/support-center.tsx#L192 | option |  | NOT TESTED |
| 826 | src/components/support-center.tsx#L193 | select |  | NOT TESTED |
| 827 | src/components/support-center.tsx#L193 | option |  | NOT TESTED |
| 828 | src/components/support-center.tsx#L193 | option |  | NOT TESTED |
| 829 | src/components/support-center.tsx#L194 | textarea |  | NOT TESTED |
| 830 | src/components/support-center.tsx#L195 | input | "file" | NOT TESTED |
| 831 | src/components/support-center.tsx#L195 | button | "button" | NOT TESTED |
| 832 | src/components/support-center.tsx#L197 | input | "checkbox" | NOT TESTED |
| 833 | src/components/support-center.tsx#L199 | button | "button" | NOT TESTED |
| 834 | src/components/support-center.tsx#L199 | button | "submit" | NOT TESTED |
| 835 | src/components/support-center.tsx#L204 | input | {ar?'بحث في التذاكر':'Search tickets'} | NOT TESTED |
| 836 | src/components/support-center.tsx#L205 | select |  | NOT TESTED |
| 837 | src/components/support-center.tsx#L205 | option |  | NOT TESTED |
| 838 | src/components/support-center.tsx#L205 | option |  | NOT TESTED |
| 839 | src/components/support-center.tsx#L206 | select |  | NOT TESTED |
| 840 | src/components/support-center.tsx#L206 | option |  | NOT TESTED |
| 841 | src/components/support-center.tsx#L206 | option |  | NOT TESTED |
| 842 | src/components/support-center.tsx#L207 | select |  | NOT TESTED |
| 843 | src/components/support-center.tsx#L207 | option |  | NOT TESTED |
| 844 | src/components/support-center.tsx#L207 | option |  | NOT TESTED |
| 845 | src/components/support-center.tsx#L208 | button | "button" | NOT TESTED |
| 846 | src/components/support-center.tsx#L209 | button | "button" | NOT TESTED |
| 847 | src/components/support-center.tsx#L214 | button | "button" | NOT TESTED |
| 848 | src/components/support-center.tsx#L215 | button | "button" | NOT TESTED |
| 849 | src/components/support-center.tsx#L223 | button | "button" | NOT TESTED |
| 850 | src/components/support-center.tsx#L230 | select |  | NOT TESTED |
| 851 | src/components/support-center.tsx#L230 | option |  | NOT TESTED |
| 852 | src/components/support-center.tsx#L231 | select |  | NOT TESTED |
| 853 | src/components/support-center.tsx#L231 | option |  | NOT TESTED |
| 854 | src/components/support-center.tsx#L232 | select |  | NOT TESTED |
| 855 | src/components/support-center.tsx#L232 | option |  | NOT TESTED |
| 856 | src/components/support-center.tsx#L232 | option |  | NOT TESTED |
| 857 | src/components/support-center.tsx#L235 | input |  | NOT TESTED |
| 858 | src/components/support-center.tsx#L235 | button | "button" | NOT TESTED |
| 859 | src/components/support-center.tsx#L235 | button | "button" | NOT TESTED |
| 860 | src/components/support-center.tsx#L239 | a |  | NOT TESTED |
| 861 | src/components/support-center.tsx#L239 | a |  | NOT TESTED |
| 862 | src/components/support-center.tsx#L239 | a |  | NOT TESTED |
| 863 | src/components/support-center.tsx#L240 | form |  | NOT TESTED |
| 864 | src/components/support-center.tsx#L240 | select | {ar?'ردود جاهزة':'Quick replies'} | NOT TESTED |
| 865 | src/components/support-center.tsx#L240 | option |  | NOT TESTED |
| 866 | src/components/support-center.tsx#L240 | option |  | NOT TESTED |
| 867 | src/components/support-center.tsx#L240 | textarea |  | NOT TESTED |
| 868 | src/components/support-center.tsx#L240 | input | "file" | NOT TESTED |
| 869 | src/components/support-center.tsx#L240 | button |  | NOT TESTED |
| 870 | src/components/support-center.tsx#L240 | button | "button" | NOT TESTED |
| 871 | src/components/support-center.tsx#L242 | details |  | NOT TESTED |
| 872 | src/components/support-center.tsx#L242 | summary |  | NOT TESTED |
| 873 | src/components/user-password-form.tsx#L49 | form | {ar ? 'تغيير كلمة مرور المستخدم' : 'Change user password'} | NOT TESTED |
| 874 | src/components/user-password-form.tsx#L59 | input | "password" | NOT TESTED |
| 875 | src/components/user-password-form.tsx#L60 | input | "password" | NOT TESTED |
| 876 | src/components/user-password-form.tsx#L63 | button |  | NOT TESTED |
| 877 | src/components/user-password-form.tsx#L64 | button | "button" | NOT TESTED |
| 878 | src/components/wallet-payments-panel.tsx#L133 | button | "button" | NOT TESTED |
| 879 | src/components/wallet-payments-panel.tsx#L154 | form |  | NOT TESTED |
| 880 | src/components/wallet-payments-panel.tsx#L155 | input | {ar ? 'نص رسالة التحويل' : 'Transfer message'} | NOT TESTED |
| 881 | src/components/wallet-payments-panel.tsx#L164 | button | "submit" | NOT TESTED |
| 882 | src/components/wallet-payments-panel.tsx#L195 | table |  | NOT TESTED |
| 883 | src/components/wallet-payments-panel.tsx#L248 | button |  | NOT TESTED |
| 884 | src/components/wallet-payments-panel.tsx#L256 | button |  | NOT TESTED |
| 885 | src/components/wallet-payments-panel.tsx#L274 | button |  | NOT TESTED |
| 886 | src/components/wallet-payments-panel.tsx#L274 | button |  | NOT TESTED |
| 887 | src/features/admin-license/device-management.tsx#L56 | button | "button" | NOT TESTED |
| 888 | src/features/admin-license/device-management.tsx#L126 | form |  | NOT TESTED |
| 889 | src/features/admin-license/device-management.tsx#L127 | input | "اسم الجهاز الجديد" | NOT TESTED |
| 890 | src/features/admin-license/device-management.tsx#L136 | button | "submit" | NOT TESTED |
| 891 | src/features/admin-license/device-management.tsx#L139 | button | "button" | NOT TESTED |
| 892 | src/features/admin-license/device-management.tsx#L146 | button | "button" | NOT TESTED |
| 893 | src/features/admin-license/device-management.tsx#L173 | button | "button" | NOT TESTED |
| 894 | src/features/admin-license/device-management.tsx#L243 | select | {`مدة اعتماد ${device.deviceName}`} | NOT TESTED |
| 895 | src/features/admin-license/device-management.tsx#L250 | option |  | NOT TESTED |
| 896 | src/features/admin-license/device-management.tsx#L251 | option |  | NOT TESTED |
| 897 | src/features/admin-license/device-management.tsx#L252 | option |  | NOT TESTED |
| 898 | src/features/admin-license/device-management.tsx#L253 | option |  | NOT TESTED |
| 899 | src/features/admin-license/device-management.tsx#L254 | option |  | NOT TESTED |
| 900 | src/features/admin-license/device-management.tsx#L255 | option |  | NOT TESTED |
| 901 | src/features/admin-license/device-management.tsx#L257 | button | "button" | NOT TESTED |
| 902 | src/features/admin-license/device-management.tsx#L266 | button | "button" | NOT TESTED |
| 903 | src/features/admin-license/device-management.tsx#L275 | button | "button" | NOT TESTED |
| 904 | src/features/admin-license/device-management.tsx#L317 | button | "button" | NOT TESTED |
| 905 | src/features/admin-license/device-management.tsx#L325 | select |  | NOT TESTED |
| 906 | src/features/admin-license/device-management.tsx#L332 | option |  | NOT TESTED |
| 907 | src/features/admin-license/device-management.tsx#L339 | select |  | NOT TESTED |
| 908 | src/features/admin-license/device-management.tsx#L345 | option |  | NOT TESTED |
| 909 | src/features/admin-license/device-management.tsx#L346 | option |  | NOT TESTED |
| 910 | src/features/admin-license/device-management.tsx#L347 | option |  | NOT TESTED |
| 911 | src/features/admin-license/device-management.tsx#L366 | table |  | NOT TESTED |
| 912 | src/features/admin-license/device-management.tsx#L396 | button | "button" | NOT TESTED |
| 913 | src/features/admin-license/device-management.tsx#L407 | button | "button" | NOT TESTED |
| 914 | src/features/restaurant/floor.tsx#L89 | button | "button" | NOT TESTED |
| 915 | src/features/restaurant/floor.tsx#L103 | button | "button" | NOT TESTED |
| 916 | src/features/restaurant/floor.tsx#L113 | button | "button" | NOT TESTED |
| 917 | src/features/restaurant/floor.tsx#L118 | button | "button" | NOT TESTED |
| 918 | src/features/restaurant/floor.tsx#L205 | button | "button" | NOT TESTED |
| 919 | src/features/restaurant/floor.tsx#L215 | button | "button" | NOT TESTED |
| 920 | src/features/restaurant/order-board.tsx#L21 | button | "button" | NOT TESTED |
| 921 | src/features/restaurant/order-board.tsx#L22 | button | "button" | NOT TESTED |
| 922 | src/features/restaurant/order-board.tsx#L23 | button | "button" | NOT TESTED |
| 923 | src/features/restaurant/order-board.tsx#L32 | button | "button" | NOT TESTED |
| 924 | src/features/restaurant/order-dialogs.tsx#L11 | button | "button" | NOT TESTED |
| 925 | src/features/restaurant/order-dialogs.tsx#L76 | form |  | NOT TESTED |
| 926 | src/features/restaurant/order-dialogs.tsx#L79 | select |  | NOT TESTED |
| 927 | src/features/restaurant/order-dialogs.tsx#L79 | option |  | NOT TESTED |
| 928 | src/features/restaurant/order-dialogs.tsx#L80 | select |  | NOT TESTED |
| 929 | src/features/restaurant/order-dialogs.tsx#L80 | option |  | NOT TESTED |
| 930 | src/features/restaurant/order-dialogs.tsx#L80 | option |  | NOT TESTED |
| 931 | src/features/restaurant/order-dialogs.tsx#L81 | select |  | NOT TESTED |
| 932 | src/features/restaurant/order-dialogs.tsx#L81 | option |  | NOT TESTED |
| 933 | src/features/restaurant/order-dialogs.tsx#L82 | select |  | NOT TESTED |
| 934 | src/features/restaurant/order-dialogs.tsx#L82 | option |  | NOT TESTED |
| 935 | src/features/restaurant/order-dialogs.tsx#L82 | option |  | NOT TESTED |
| 936 | src/features/restaurant/order-dialogs.tsx#L83 | select |  | NOT TESTED |
| 937 | src/features/restaurant/order-dialogs.tsx#L83 | option |  | NOT TESTED |
| 938 | src/features/restaurant/order-dialogs.tsx#L83 | option |  | NOT TESTED |
| 939 | src/features/restaurant/order-dialogs.tsx#L84 | button | "button" | NOT TESTED |
| 940 | src/features/restaurant/order-dialogs.tsx#L84 | select |  | NOT TESTED |
| 941 | src/features/restaurant/order-dialogs.tsx#L84 | option |  | NOT TESTED |
| 942 | src/features/restaurant/order-dialogs.tsx#L84 | option |  | NOT TESTED |
| 943 | src/features/restaurant/order-dialogs.tsx#L84 | input | "number" | NOT TESTED |
| 944 | src/features/restaurant/order-dialogs.tsx#L86 | button | "button" | NOT TESTED |
| 945 | src/features/restaurant/order-dialogs.tsx#L87 | input | "checkbox" | NOT TESTED |
| 946 | src/features/restaurant/order-dialogs.tsx#L88 | button | "button" | NOT TESTED |
| 947 | src/features/restaurant/order-dialogs.tsx#L89 | button | "button" | NOT TESTED |
| 948 | src/features/restaurant/order-dialogs.tsx#L91 | button | "submit" | NOT TESTED |
| 949 | src/features/restaurant/order-dialogs.tsx#L91 | button | "button" | NOT TESTED |
| 950 | src/features/restaurant/order-dialogs.tsx#L101 | button | "button" | NOT TESTED |
| 951 | src/features/restaurant/order-dialogs.tsx#L101 | button | "button" | NOT TESTED |
| 952 | src/features/restaurant/order-dialogs.tsx#L113 | form |  | NOT TESTED |
| 953 | src/features/restaurant/order-dialogs.tsx#L113 | select |  | NOT TESTED |
| 954 | src/features/restaurant/order-dialogs.tsx#L113 | option |  | NOT TESTED |
| 955 | src/features/restaurant/order-dialogs.tsx#L113 | option |  | NOT TESTED |
| 956 | src/features/restaurant/order-dialogs.tsx#L113 | option |  | NOT TESTED |
| 957 | src/features/restaurant/order-dialogs.tsx#L113 | option |  | NOT TESTED |
| 958 | src/features/restaurant/order-dialogs.tsx#L113 | select |  | NOT TESTED |
| 959 | src/features/restaurant/order-dialogs.tsx#L113 | option |  | NOT TESTED |
| 960 | src/features/restaurant/order-dialogs.tsx#L113 | option |  | NOT TESTED |
| 961 | src/features/restaurant/order-dialogs.tsx#L113 | input |  | NOT TESTED |
| 962 | src/features/restaurant/order-dialogs.tsx#L113 | input | "number" | NOT TESTED |
| 963 | src/features/restaurant/order-dialogs.tsx#L113 | button | "submit" | NOT TESTED |
| 964 | src/features/restaurant/order-dialogs.tsx#L113 | button | "button" | NOT TESTED |
| 965 | src/features/restaurant/workspace.tsx#L105 | button | "button" | NOT TESTED |
| 966 | src/features/restaurant/workspace.tsx#L105 | button | "button" | NOT TESTED |
| 967 | src/features/restaurant/workspace.tsx#L106 | button | "button" | NOT TESTED |
| 968 | src/features/restaurant/workspace.tsx#L108 | select |  | NOT TESTED |
| 969 | src/features/restaurant/workspace.tsx#L108 | option |  | NOT TESTED |
| 970 | src/features/restaurant/workspace.tsx#L108 | option |  | NOT TESTED |
| 971 | src/features/restaurant/workspace.tsx#L111 | input |  | NOT TESTED |
| 972 | src/features/restaurant/workspace.tsx#L111 | select |  | NOT TESTED |
| 973 | src/features/restaurant/workspace.tsx#L111 | option |  | NOT TESTED |
| 974 | src/features/restaurant/workspace.tsx#L111 | option |  | NOT TESTED |
| 975 | src/features/restaurant/workspace.tsx#L111 | button | "button" | NOT TESTED |
| 976 | src/features/retail/appearance.tsx#L22 | button | "button" | NOT TESTED |
| 977 | src/features/retail/appearance.tsx#L25 | input | "range" | NOT TESTED |
| 978 | src/features/retail/appearance.tsx#L26 | input | "range" | NOT TESTED |
| 979 | src/features/retail/appearance.tsx#L27 | select |  | NOT TESTED |
| 980 | src/features/retail/appearance.tsx#L27 | option |  | NOT TESTED |
| 981 | src/features/retail/appearance.tsx#L27 | option |  | NOT TESTED |
| 982 | src/features/retail/appearance.tsx#L27 | option |  | NOT TESTED |
| 983 | src/features/retail/appearance.tsx#L28 | input | "range" | NOT TESTED |
| 984 | src/features/retail/appearance.tsx#L29 | input | "checkbox" | NOT TESTED |
| 985 | src/features/retail/appearance.tsx#L30 | input | "checkbox" | NOT TESTED |
| 986 | src/features/retail/appearance.tsx#L32 | button | "button" | NOT TESTED |
| 987 | src/features/retail/header.tsx#L244 | button | "button" | NOT TESTED |
| 988 | src/features/retail/header.tsx#L261 | button | "button" | NOT TESTED |
| 989 | src/features/retail/header.tsx#L276 | button | "button" | NOT TESTED |
| 990 | src/features/retail/header.tsx#L290 | button | "button" | NOT TESTED |
| 991 | src/features/retail/header.tsx#L290 | button | "button" | NOT TESTED |
| 992 | src/features/retail/header.tsx#L291 | button | "button" | NOT TESTED |
| 993 | src/features/retail/header.tsx#L292 | select | {lang === 'ar' ? 'الفرع الحالي' : 'Current branch'} | NOT TESTED |
| 994 | src/features/retail/header.tsx#L292 | option |  | NOT TESTED |
| 995 | src/features/retail/header.tsx#L292 | button | "button" | NOT TESTED |
| 996 | src/features/retail/header.tsx#L292 | button | "button" | NOT TESTED |
| 997 | src/features/retail/header.tsx#L293 | button | "button" | NOT TESTED |
| 998 | src/features/retail/header.tsx#L297 | button | "button" | NOT TESTED |
| 999 | src/features/retail/home.tsx#L287 | button |  | NOT TESTED |
| 1000 | src/features/retail/home.tsx#L343 | button | "button" | NOT TESTED |
| 1001 | src/features/retail/home.tsx#L346 | button | "button" | NOT TESTED |
| 1002 | src/features/retail/home.tsx#L357 | button |  | NOT TESTED |
| 1003 | src/features/retail/home.tsx#L357 | a |  | NOT TESTED |
| 1004 | src/features/retail/home.tsx#L357 | button |  | NOT TESTED |
| 1005 | src/features/retail/login-screen.tsx#L27 | details |  | NOT TESTED |
| 1006 | src/features/retail/login-screen.tsx#L27 | summary |  | NOT TESTED |
| 1007 | src/features/retail/notifications.tsx#L98 | button |  | NOT TESTED |
| 1008 | src/features/retail/notifications.tsx#L98 | button |  | NOT TESTED |
| 1009 | src/features/retail/notifications.tsx#L101 | button |  | NOT TESTED |
| 1010 | src/features/retail/notifications.tsx#L102 | button |  | NOT TESTED |
| 1011 | src/features/retail/notifications.tsx#L103 | button |  | NOT TESTED |
| 1012 | src/features/retail/notifications.tsx#L113 | button |  | NOT TESTED |
| 1013 | src/features/retail/online-import.tsx#L142 | button |  | NOT TESTED |
| 1014 | src/features/retail/online-import.tsx#L143 | input | "file" | NOT TESTED |
| 1015 | src/features/retail/online-import.tsx#L145 | table |  | NOT TESTED |
| 1016 | src/features/retail/online-import.tsx#L145 | button |  | NOT TESTED |
| 1017 | src/features/retail/online-import.tsx#L146 | table |  | NOT TESTED |
| 1018 | src/features/retail/pos-workspace.tsx#L418 | button | "button" | NOT TESTED |
| 1019 | src/features/retail/pos-workspace.tsx#L418 | button | "button" | NOT TESTED |
| 1020 | src/features/retail/pos-workspace.tsx#L418 | button | "button" | NOT TESTED |
| 1021 | src/features/retail/pos-workspace.tsx#L418 | button | "button" | NOT TESTED |
| 1022 | src/features/retail/pos-workspace.tsx#L418 | button |  | NOT TESTED |
| 1023 | src/features/retail/pos-workspace.tsx#L419 | button | "button" | NOT TESTED |
| 1024 | src/features/retail/pos-workspace.tsx#L420 | button | "button" | NOT TESTED |
| 1025 | src/features/retail/pos-workspace.tsx#L432 | button | "button" | NOT TESTED |
| 1026 | src/features/retail/pos-workspace.tsx#L435 | input | {lang === 'ar' ? 'امسح سيريال أو IMEI الجهاز داخل العرض' : 'Scan the device in this offer'} | NOT TESTED |
| 1027 | src/features/retail/pos-workspace.tsx#L445 | input | {lang === 'ar' ? 'سيريال أو IMEI الجهاز المباع' : 'Device Serial / IMEI'} | NOT TESTED |
| 1028 | src/features/retail/pos-workspace.tsx#L451 | button | "button" | NOT TESTED |
| 1029 | src/features/retail/pos-workspace.tsx#L452 | input | {lang === 'ar' ? `كمية ${it.ar}` : `Quantity ${it.en}`} | NOT TESTED |
| 1030 | src/features/retail/pos-workspace.tsx#L453 | button | "button" | NOT TESTED |
| 1031 | src/features/retail/pos-workspace.tsx#L468 | select |  | NOT TESTED |
| 1032 | src/features/retail/pos-workspace.tsx#L469 | option |  | NOT TESTED |
| 1033 | src/features/retail/pos-workspace.tsx#L470 | option |  | NOT TESTED |
| 1034 | src/features/retail/pos-workspace.tsx#L475 | select |  | NOT TESTED |
| 1035 | src/features/retail/pos-workspace.tsx#L476 | option |  | NOT TESTED |
| 1036 | src/features/retail/pos-workspace.tsx#L477 | option |  | NOT TESTED |
| 1037 | src/features/retail/pos-workspace.tsx#L484 | select |  | NOT TESTED |
| 1038 | src/features/retail/pos-workspace.tsx#L485 | option |  | NOT TESTED |
| 1039 | src/features/retail/pos-workspace.tsx#L486 | option |  | NOT TESTED |
| 1040 | src/features/retail/pos-workspace.tsx#L491 | input | "number" | NOT TESTED |
| 1041 | src/features/retail/pos-workspace.tsx#L495 | input | "number" | NOT TESTED |
| 1042 | src/features/retail/pos-workspace.tsx#L501 | input |  | NOT TESTED |
| 1043 | src/features/retail/pos-workspace.tsx#L505 | input |  | NOT TESTED |
| 1044 | src/features/retail/pos-workspace.tsx#L511 | input |  | NOT TESTED |
| 1045 | src/features/retail/pos-workspace.tsx#L526 | button | "button" | NOT TESTED |
| 1046 | src/features/retail/pos-workspace.tsx#L538 | button | "button" | NOT TESTED |
| 1047 | src/features/retail/pos-workspace.tsx#L538 | input | "number" | NOT TESTED |
| 1048 | src/features/retail/pos-workspace.tsx#L538 | button | "button" | NOT TESTED |
| 1049 | src/features/retail/pos-workspace.tsx#L538 | input | "number" | NOT TESTED |
| 1050 | src/features/retail/pos-workspace.tsx#L538 | input | "number" | NOT TESTED |
| 1051 | src/features/retail/pos-workspace.tsx#L538 | input |  | NOT TESTED |
| 1052 | src/features/retail/pos-workspace.tsx#L538 | input |  | NOT TESTED |
| 1053 | src/features/retail/pos-workspace.tsx#L538 | input |  | NOT TESTED |
| 1054 | src/features/retail/pos-workspace.tsx#L538 | input | "checkbox" | NOT TESTED |
| 1055 | src/features/retail/pos-workspace.tsx#L538 | button | "button" | NOT TESTED |
| 1056 | src/features/retail/pos-workspace.tsx#L539 | button |  | NOT TESTED |
| 1057 | src/features/retail/pos-workspace.tsx#L539 | button | "button" | NOT TESTED |
| 1058 | src/features/retail/pos-workspace.tsx#L539 | button |  | NOT TESTED |
| 1059 | src/features/retail/pos-workspace.tsx#L539 | button |  | NOT TESTED |
| 1060 | src/features/retail/pos-workspace.tsx#L540 | input | {lang === "ar" ? "بحث في كتالوج المنتجات بالاسم أو الكود أو الباركود" : "Search product catalog | NOT TESTED |
| 1061 | src/features/retail/pos-workspace.tsx#L540 | button | "button" | NOT TESTED |
| 1062 | src/features/retail/pos-workspace.tsx#L540 | button | "button" | NOT TESTED |
| 1063 | src/features/retail/pos-workspace.tsx#L540 | button | {lang === 'ar' ? 'مسح البحث' : 'Clear search'} | NOT TESTED |
| 1064 | src/features/retail/pos-workspace.tsx#L549 | button | "button" | NOT TESTED |
| 1065 | src/features/retail/pos-workspace.tsx#L553 | button |  | NOT TESTED |
| 1066 | src/features/retail/pos-workspace.tsx#L553 | button |  | NOT TESTED |
| 1067 | src/features/retail/pos-workspace.tsx#L553 | button |  | NOT TESTED |
| 1068 | src/features/retail/pos-workspace.tsx#L553 | button | "button" | NOT TESTED |
| 1069 | src/features/retail/pos-workspace.tsx#L578 | button | "button" | NOT TESTED |
| 1070 | src/features/retail/pos-workspace.tsx#L586 | button | "button" | NOT TESTED |
| 1071 | src/features/retail/pos-workspace.tsx#L670 | button | "button" | NOT TESTED |
| 1072 | src/features/retail/pos-workspace.tsx#L671 | button | "button" | NOT TESTED |
| 1073 | src/features/retail/reports.tsx#L103 | button |  | NOT TESTED |
| 1074 | src/features/retail/reports.tsx#L103 | button |  | NOT TESTED |
| 1075 | src/features/retail/reports.tsx#L103 | button |  | NOT TESTED |
| 1076 | src/features/retail/reports.tsx#L105 | input | "date" | NOT TESTED |
| 1077 | src/features/retail/reports.tsx#L106 | input | "date" | NOT TESTED |
| 1078 | src/features/retail/reports.tsx#L107 | select |  | NOT TESTED |
| 1079 | src/features/retail/reports.tsx#L107 | option |  | NOT TESTED |
| 1080 | src/features/retail/reports.tsx#L107 | option |  | NOT TESTED |
| 1081 | src/features/retail/reports.tsx#L108 | select |  | NOT TESTED |
| 1082 | src/features/retail/reports.tsx#L108 | option |  | NOT TESTED |
| 1083 | src/features/retail/reports.tsx#L108 | option |  | NOT TESTED |
| 1084 | src/features/retail/reports.tsx#L108 | option |  | NOT TESTED |
| 1085 | src/features/retail/reports.tsx#L109 | input |  | NOT TESTED |
| 1086 | src/features/retail/reports.tsx#L112 | button | "button" | NOT TESTED |
| 1087 | src/features/retail/reports.tsx#L116 | button | "button" | NOT TESTED |
| 1088 | src/features/retail/reports.tsx#L117 | table |  | NOT TESTED |
| 1089 | src/features/retail/reports.tsx#L117 | button | "button" | NOT TESTED |
| 1090 | src/features/retail/reports.tsx#L117 | button | "button" | NOT TESTED |
| 1091 | src/features/retail/retail-home.tsx#L197 | a |  | NOT TESTED |
| 1092 | src/features/retail/retail-home.tsx#L201 | button | "button" | NOT TESTED |
| 1093 | src/features/retail/retail-home.tsx#L202 | details |  | NOT TESTED |
| 1094 | src/features/retail/retail-home.tsx#L202 | summary |  | NOT TESTED |
| 1095 | src/features/retail/retail-home.tsx#L202 | a |  | NOT TESTED |
| 1096 | src/features/retail/sales-returns.tsx#L212 | button | "button" | NOT TESTED |
| 1097 | src/features/retail/sales-returns.tsx#L217 | button | "button" | NOT TESTED |
| 1098 | src/features/retail/sales-returns.tsx#L232 | button |  | NOT TESTED |
| 1099 | src/features/retail/sales-returns.tsx#L233 | button |  | NOT TESTED |
| 1100 | src/features/retail/sales-returns.tsx#L263 | button | "button" | NOT TESTED |
| 1101 | src/features/retail/sales-returns.tsx#L266 | button | "button" | NOT TESTED |
| 1102 | src/features/retail/sales-returns.tsx#L269 | button | "button" | NOT TESTED |
| 1103 | src/features/retail/sales-returns.tsx#L272 | button | "button" | NOT TESTED |
| 1104 | src/features/retail/sales-returns.tsx#L278 | input | {ar ? 'بحث في سجل المرتجعات' : 'Search returns'} | NOT TESTED |
| 1105 | src/features/retail/sales-returns.tsx#L291 | button | "button" | NOT TESTED |
| 1106 | src/features/retail/sales-returns.tsx#L293 | table |  | NOT TESTED |
| 1107 | src/features/retail/sales-returns.tsx#L346 | button | "button" | NOT TESTED |
| 1108 | src/features/retail/sales-returns.tsx#L350 | button | "button" | NOT TESTED |
| 1109 | src/features/retail/sales-returns.tsx#L354 | button | "button" | NOT TESTED |
| 1110 | src/features/retail/sales-returns.tsx#L359 | button | "button" | NOT TESTED |
| 1111 | src/features/retail/sales-returns.tsx#L378 | button |  | NOT TESTED |
| 1112 | src/features/retail/sales-returns.tsx#L385 | button | "button" | NOT TESTED |
| 1113 | src/features/retail/sales-returns.tsx#L392 | input |  | NOT TESTED |
| 1114 | src/features/retail/sales-returns.tsx#L399 | button |  | NOT TESTED |
| 1115 | src/features/retail/sales-returns.tsx#L417 | table |  | NOT TESTED |
| 1116 | src/features/retail/sales-returns.tsx#L435 | input | {ar ? 'امسح سيريال الجهاز أو IMEI' : 'Scan device serial or IMEI'} | NOT TESTED |
| 1117 | src/features/retail/sales-returns.tsx#L440 | input | {ar ? `كمية مرتجع ${item.name}` : `Return quantity for ${item.name}`} | NOT TESTED |
| 1118 | src/features/retail/sales-returns.tsx#L443 | select | {ar ? `حالة مرتجع ${item.name}` : `Return condition for ${item.name}`} | NOT TESTED |
| 1119 | src/features/retail/sales-returns.tsx#L444 | option |  | NOT TESTED |
| 1120 | src/features/retail/sales-returns.tsx#L445 | option |  | NOT TESTED |
| 1121 | src/features/retail/sales-returns.tsx#L458 | select |  | NOT TESTED |
| 1122 | src/features/retail/sales-returns.tsx#L459 | option |  | NOT TESTED |
| 1123 | src/features/retail/sales-returns.tsx#L460 | option |  | NOT TESTED |
| 1124 | src/features/retail/sales-returns.tsx#L461 | option |  | NOT TESTED |
| 1125 | src/features/retail/sales-returns.tsx#L462 | option |  | NOT TESTED |
| 1126 | src/features/retail/sales-returns.tsx#L466 | input |  | NOT TESTED |
| 1127 | src/features/retail/sales-returns.tsx#L472 | button | "button" | NOT TESTED |
| 1128 | src/features/retail/sales-returns.tsx#L476 | button | "button" | NOT TESTED |
| 1129 | src/features/retail/sales-returns.tsx#L491 | button | "button" | NOT TESTED |
| 1130 | src/features/retail/sales-returns.tsx#L504 | table |  | NOT TESTED |
| 1131 | src/features/retail/sales-returns.tsx#L541 | button | "button" | NOT TESTED |
| 1132 | src/features/retail/sales-returns.tsx#L545 | button | "button" | NOT TESTED |
| 1133 | src/features/retail/sales-returns.tsx#L552 | button | "button" | NOT TESTED |
| 1134 | src/features/retail/sales-returns.tsx#L553 | button | "button" | NOT TESTED |
| 1135 | src/features/retail/sales-returns.tsx#L564 | button | "button" | NOT TESTED |
| 1136 | src/features/retail/sales-returns.tsx#L581 | table |  | NOT TESTED |
| 1137 | src/features/retail/sales-returns.tsx#L605 | button | "button" | NOT TESTED |
| 1138 | src/features/retail/sales-returns.tsx#L606 | button | "button" | NOT TESTED |
| 1139 | src/features/retail/sidebar.tsx#L105 | button | "button" | NOT TESTED |
| 1140 | src/features/retail/sidebar.tsx#L114 | button | "button" | NOT TESTED |
| 1141 | src/features/retail/sidebar.tsx#L122 | button | "button" | NOT TESTED |
| 1142 | src/features/retail/sidebar.tsx#L123 | button | "button" | NOT TESTED |
| 1143 | src/features/retail/sidebar.tsx#L124 | button | "button" | NOT TESTED |
| 1144 | src/features/retail/sidebar.tsx#L124 | button | "button" | NOT TESTED |
| 1145 | src/features/retail/sidebar.tsx#L129 | button | "button" | NOT TESTED |
| 1146 | src/features/retail/sidebar.tsx#L129 | button | "button" | NOT TESTED |
| 1147 | src/features/retail/sidebar.tsx#L129 | input | {lang === 'ar' ? 'بحث في كل القوائم' : 'Search all menus'} | NOT TESTED |
| 1148 | src/features/retail/ui-states.tsx#L24 | button |  | NOT TESTED |
