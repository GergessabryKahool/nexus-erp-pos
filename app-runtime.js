(function () {
  if (typeof window === 'undefined' || window.__NEXUS_APP_RUNTIME__) return;
  window.__NEXUS_APP_RUNTIME__ = true;

  var BASE = '/nexus-erp-pos';
  var STORAGE_KEY = 'nexus_pos_runtime_v2';
  var SCHEMAS = {"resources":{"purchase-returns":{"ar":"مرتجعات الموردين","en":"Supplier returns","write":false,"fields":[{"key":"return_number","ar":"رقم المرتجع","en":"Return"},{"key":"supplier_id","ar":"المورد","en":"Supplier","type":"select","reference":"suppliers","required":true},{"key":"warehouse_id","ar":"المخزن","en":"Warehouse","type":"select","reference":"warehouses","required":true},{"key":"quantity","ar":"الكمية","en":"Quantity","type":"number","required":true,"min":0},{"key":"inventory_value","ar":"التكلفة الدفترية","en":"Book cost","type":"number","required":true,"min":0},{"key":"credit_amount","ar":"إشعار المورد","en":"Supplier credit","type":"number","required":true,"min":0},{"key":"notes","ar":"السبب","en":"Reason"},{"key":"created_at","ar":"التاريخ","en":"Date"}]},"supplier-credits":{"ar":"أرصدة دائنة لدى الموردين","en":"Supplier credit notes","write":false,"fields":[{"key":"supplier_id","ar":"المورد","en":"Supplier","type":"select","reference":"suppliers","required":true},{"key":"branch_id","ar":"الفرع","en":"Branch","type":"select","reference":"branches","required":true},{"key":"amount","ar":"الإجمالي","en":"Total","type":"number","required":true,"min":0},{"key":"applied_amount","ar":"تسوية الفواتير","en":"Applied to invoices","type":"number","required":true,"min":0},{"key":"refunded_amount","ar":"مبالغ مستردة","en":"Refunded","type":"number","required":true,"min":0},{"key":"created_at","ar":"التاريخ","en":"Date"}]},"bank-reconciliations":{"ar":"مطابقة البنوك","en":"Bank reconciliation","write":false,"fields":[{"key":"bank_id","ar":"البنك","en":"Bank","type":"select","reference":"banks","required":true},{"key":"branch_id","ar":"الفرع","en":"Branch","type":"select","reference":"branches","required":true},{"key":"statement_date","ar":"تاريخ الكشف","en":"Statement date","type":"date","required":true},{"key":"statement_balance","ar":"رصيد الكشف","en":"Statement","type":"number","required":true,"min":0},{"key":"ledger_balance","ar":"رصيد الدفتر","en":"Ledger","type":"number","required":true,"min":0},{"key":"difference","ar":"الفرق","en":"Difference","type":"number","required":true,"min":0},{"key":"status","ar":"الحالة","en":"Status"},{"key":"invalidated_at","ar":"أعيدت للمراجعة","en":"Reopened at"}]},"loyalty-programs":{"ar":"إعداد برنامج الولاء","en":"Loyalty program settings","write":true,"fields":[{"key":"branch_id","ar":"الفرع","en":"Branch","type":"select","reference":"branches","required":true},{"key":"name","ar":"الاسم","en":"Name","required":true},{"key":"points_per_currency","ar":"النقاط لكل وحدة نقدية قبل الضريبة","en":"Points per pre-tax currency unit","type":"number","required":true,"min":0,"max":1000},{"key":"active","ar":"نشط","en":"Active","type":"boolean"}]},"loyalty-accounts":{"ar":"أرصدة نقاط العملاء","en":"Customer points","write":false,"fields":[{"key":"branch_id","ar":"الفرع","en":"Branch","type":"select","reference":"branches","required":true},{"key":"customer_id","ar":"العميل","en":"Customer","type":"select","reference":"customers","required":true},{"key":"balance","ar":"رصيد النقاط","en":"Points balance","type":"number","required":true,"min":0},{"key":"lifetime_earned","ar":"إجمالي المكتسب","en":"Lifetime earned","type":"number","required":true,"min":0}]},"loyalty-movements":{"ar":"حركات النقاط","en":"Points ledger","write":false,"fields":[{"key":"account_id","ar":"حساب النقاط","en":"Points account"},{"key":"points","ar":"النقاط","en":"Points","type":"number","required":true,"min":0},{"key":"kind","ar":"العملية","en":"Operation"},{"key":"created_at","ar":"التاريخ","en":"Date"}]},"loyalty-rewards":{"ar":"المكافآت","en":"Rewards","write":true,"fields":[{"key":"branch_id","ar":"الفرع","en":"Branch","type":"select","reference":"branches","required":true},{"key":"name","ar":"الاسم","en":"Name","required":true},{"key":"points_cost","ar":"النقاط المطلوبة","en":"Points required","type":"number","required":true,"min":1},{"key":"discount_amount","ar":"قيمة الخصم قبل الضريبة","en":"Pre-tax discount value","type":"number","required":true,"min":0.0001},{"key":"active","ar":"نشط","en":"Active","type":"boolean"}]},"reward-coupons":{"ar":"مكافآت مستبدلة","en":"Redeemed rewards","write":false,"fields":[{"key":"branch_id","ar":"الفرع","en":"Branch","type":"select","reference":"branches","required":true},{"key":"customer_id","ar":"العميل","en":"Customer","type":"select","reference":"customers","required":true},{"key":"reward_id","ar":"المكافأة","en":"Reward","type":"select","reference":"loyalty-rewards","required":true},{"key":"amount","ar":"قيمة الخصم","en":"Discount","type":"number","required":true,"min":0},{"key":"points_spent","ar":"النقاط المستخدمة","en":"Points used","type":"number","required":true,"min":0},{"key":"status","ar":"الحالة","en":"Status"},{"key":"created_at","ar":"التاريخ","en":"Date"}]},"gift-cards":{"ar":"بطاقات الهدايا","en":"Gift cards","write":false,"fields":[{"key":"branch_id","ar":"الفرع","en":"Branch","type":"select","reference":"branches","required":true},{"key":"masked_code","ar":"البطاقة","en":"Card"},{"key":"initial_amount","ar":"قيمة الإصدار","en":"Issued value","type":"number","required":true,"min":0},{"key":"balance","ar":"الرصيد","en":"Balance","type":"number","required":true,"min":0},{"key":"expires_on","ar":"الصلاحية","en":"Expiry","type":"date"},{"key":"active","ar":"نشط","en":"Active","type":"boolean"},{"key":"created_at","ar":"تاريخ الإصدار","en":"Issued on"}]},"campaigns":{"ar":"الحملات البريدية","en":"Email campaigns","write":true,"fields":[{"key":"branch_id","ar":"الفرع","en":"Branch","type":"select","reference":"branches","required":true},{"key":"name","ar":"الاسم","en":"Name","required":true},{"key":"subject","ar":"عنوان الرسالة","en":"Subject","required":true},{"key":"body","ar":"نص الرسالة — {{name}} لاسم العميل","en":"Message text — {{name}} for customer name","required":true},{"key":"group_code","ar":"مجموعة العملاء (اختياري)","en":"Customer group (optional)"},{"key":"status","ar":"الحالة","en":"Status","readOnly":true}]},"campaign-messages":{"ar":"نتائج إرسال الحملات","en":"Campaign delivery","write":false,"fields":[{"key":"campaign_id","ar":"الحملة","en":"Campaign","type":"select","reference":"campaigns","required":true},{"key":"customer_id","ar":"العميل","en":"Customer","type":"select","reference":"customers","required":true},{"key":"email","ar":"البريد","en":"Email"},{"key":"status","ar":"الحالة","en":"Status"},{"key":"error","ar":"نتيجة المحاولة","en":"Attempt result"},{"key":"sent_at","ar":"وقت الإرسال","en":"Sent at"}]},"restaurant-modifiers":{"ar":"اختيارات وإضافات الأصناف","en":"Menu modifiers","write":true,"fields":[{"key":"product_id","ar":"الصنف","en":"Product","type":"select","reference":"products","required":true},{"key":"name","ar":"الاسم","en":"Name","required":true},{"key":"price_delta","ar":"إضافة على سعر الوحدة","en":"Additional unit price","type":"number","required":true,"min":0},{"key":"ingredient_product_id","ar":"مكوّن مخزني اختياري","en":"Optional stock ingredient","type":"select","reference":"products","required":false},{"key":"ingredient_unit_id","ar":"وحدة المكون","en":"Ingredient unit","type":"select","reference":"units","required":false},{"key":"ingredient_quantity","ar":"كمية المكون لكل وحدة","en":"Ingredient quantity per unit","type":"number","required":true,"min":0},{"key":"active","ar":"نشط","en":"Active","type":"boolean"}]},"inventory-batches":{"ar":"التشغيلات والصلاحية","en":"Batches and expiry","write":false,"fields":[{"key":"warehouse_id","ar":"المخزن","en":"Warehouse","type":"select","reference":"warehouses","required":true},{"key":"product_id","ar":"المنتج","en":"Product","type":"select","reference":"products","required":true},{"key":"lot_code","ar":"التشغيلة","en":"Lot code"},{"key":"expires_on","ar":"انتهاء الصلاحية","en":"Expiry","type":"date"},{"key":"quantity","ar":"الكمية بوحدة المخزون","en":"Inventory-unit quantity","type":"number","required":true,"min":0}]},"recipes":{"ar":"وصفات الإنتاج","en":"Production recipes","write":true,"fields":[{"key":"product_id","ar":"المنتج النهائي","en":"Finished product","type":"select","reference":"products","required":true},{"key":"yield_quantity","ar":"عدد وحدات الناتج","en":"Yield quantity","type":"number","required":true,"min":0.000001},{"key":"yield_unit_id","ar":"وحدة الناتج","en":"Yield unit","type":"select","reference":"units","required":true},{"key":"active","ar":"نشط","en":"Active","type":"boolean"}]},"recipe-items":{"ar":"مكونات الوصفات","en":"Recipe ingredients","write":true,"fields":[{"key":"recipe_id","ar":"الوصفة","en":"Recipe","type":"select","reference":"recipes","required":true},{"key":"ingredient_product_id","ar":"المكون","en":"Ingredient","type":"select","reference":"products","required":true},{"key":"unit_id","ar":"الوحدة","en":"Unit","type":"select","reference":"units","required":true},{"key":"quantity","ar":"الكمية لكل دفعة وصفة","en":"Quantity per recipe batch","type":"number","required":true,"min":0.000001}]},"barcodes":{"ar":"باركود المنتجات","en":"Product barcodes","write":true,"fields":[{"key":"product_id","ar":"المنتج","en":"Product","type":"select","reference":"products","required":true},{"key":"unit_id","ar":"الوحدة","en":"Unit","type":"select","reference":"units","required":true},{"key":"code","ar":"الكود","en":"Code","required":true},{"key":"symbology","ar":"النوع","en":"Type","options":["EAN13","CODE128","QR"]},{"key":"primary_barcode","ar":"باركود رئيسي","en":"Primary barcode","type":"boolean","default":false}]},"stock-counts":{"ar":"سجل الجرد المرحّل","en":"Posted stock counts","write":false,"fields":[{"key":"warehouse_id","ar":"المخزن","en":"Warehouse","type":"select","reference":"warehouses","required":true},{"key":"product_id","ar":"المنتج","en":"Product","type":"select","reference":"products","required":true},{"key":"expected_quantity","ar":"المتوقع","en":"Expected","type":"number","required":true,"min":0},{"key":"counted_quantity","ar":"المعدود","en":"Counted","type":"number","required":true,"min":0},{"key":"variance","ar":"الفرق","en":"Variance","type":"number","required":true,"min":0},{"key":"notes","ar":"السبب","en":"Reason"},{"key":"created_at","ar":"التاريخ","en":"Date"}]},"stock-reservations":{"ar":"حجوزات المخزون","en":"Stock reservations","write":false,"fields":[{"key":"warehouse_id","ar":"المخزن","en":"Warehouse","type":"select","reference":"warehouses","required":true},{"key":"product_id","ar":"المنتج","en":"Product","type":"select","reference":"products","required":true},{"key":"quantity","ar":"الكمية","en":"Quantity","type":"number","required":true,"min":0},{"key":"reference","ar":"المرجع","en":"Reference"},{"key":"status","ar":"الحالة","en":"Status"},{"key":"created_at","ar":"التاريخ","en":"Date"}]},"label-batches":{"ar":"دفعات الملصقات المجهزة","en":"Prepared label batches","write":false,"fields":[{"key":"product_id","ar":"المنتج","en":"Product","type":"select","reference":"products","required":true},{"key":"branch_id","ar":"الفرع","en":"Branch","type":"select","reference":"branches","required":true},{"key":"label_count","ar":"العدد","en":"Count","type":"number","required":true,"min":0},{"key":"format","ar":"التنسيق","en":"Format"},{"key":"created_at","ar":"التاريخ","en":"Date"}]},"applicants":{"ar":"المتقدمون للوظائف","en":"Applicants","write":true,"fields":[{"key":"name","ar":"الاسم","en":"Name","required":true},{"key":"branch_id","ar":"الفرع","en":"Branch","type":"select","reference":"branches","required":true},{"key":"email","ar":"البريد","en":"Email"},{"key":"phone","ar":"الهاتف","en":"Phone"},{"key":"position","ar":"الوظيفة","en":"Position","required":true},{"key":"status","ar":"الحالة","en":"Status","options":["APPLIED","SCREENING","INTERVIEW","HIRED","REJECTED"]},{"key":"notes","ar":"ملاحظات","en":"Notes"}]},"interviews":{"ar":"مقابلات التوظيف","en":"Interviews","write":true,"fields":[{"key":"applicant_id","ar":"المتقدم","en":"Applicant","type":"select","reference":"applicants","required":true},{"key":"scheduled_at","ar":"الموعد","en":"Scheduled at","type":"datetime-local","required":true},{"key":"interviewer","ar":"مسؤول المقابلة","en":"Interviewer","required":true},{"key":"status","ar":"الحالة","en":"Status","options":["SCHEDULED","COMPLETED","CANCELLED"]},{"key":"notes","ar":"ملاحظات","en":"Notes"}]},"goals":{"ar":"أهداف الموظفين","en":"Employee goals","write":true,"fields":[{"key":"employee_id","ar":"الموظف","en":"Employee","type":"select","reference":"employees","required":true},{"key":"title","ar":"الهدف","en":"Goal","required":true},{"key":"due_date","ar":"الموعد المستهدف","en":"Due date","type":"date","required":true},{"key":"progress","ar":"الإنجاز %","en":"Progress %","type":"number","required":true,"min":0,"max":100},{"key":"notes","ar":"ملاحظات","en":"Notes"}]},"reviews":{"ar":"تقييمات الموظفين","en":"Employee reviews","write":true,"fields":[{"key":"employee_id","ar":"الموظف","en":"Employee","type":"select","reference":"employees","required":true},{"key":"review_date","ar":"تاريخ التقييم","en":"Review date","type":"date","required":true},{"key":"score","ar":"الدرجة من 5","en":"Score out of 5","type":"number","required":true,"min":0,"max":5},{"key":"notes","ar":"تفاصيل التقييم","en":"Review notes","required":true}]},"contracts":{"ar":"سجل بيانات العقود","en":"Contract register","write":true,"fields":[{"key":"employee_id","ar":"الموظف","en":"Employee","type":"select","reference":"employees","required":true},{"key":"contract_number","ar":"رقم العقد","en":"Contract number","required":true},{"key":"starts_on","ar":"بداية العقد","en":"Starts on","type":"date","required":true},{"key":"ends_on","ar":"نهاية العقد","en":"Ends on","type":"date","required":true},{"key":"notes","ar":"الشروط والملاحظات","en":"Terms and notes"}]},"reservations":{"ar":"حجوزات المطعم","en":"Restaurant reservations","write":false,"fields":[{"key":"guest_name","ar":"الضيف","en":"Guest"},{"key":"guest_phone","ar":"الهاتف","en":"Phone"},{"key":"branch_id","ar":"الفرع","en":"Branch","type":"select","reference":"branches","required":true},{"key":"table_id","ar":"الطاولة","en":"Table","type":"select","reference":"tables","required":true},{"key":"party_size","ar":"عدد الأفراد","en":"Guests","type":"number","required":true,"min":1},{"key":"reserved_at","ar":"من","en":"From"},{"key":"ends_at","ar":"إلى","en":"To"},{"key":"status","ar":"الحالة","en":"Status"}]},"branches":{"ar":"الفروع","en":"Branches","write":true,"fields":[{"key":"code","ar":"الكود","en":"Code","required":true},{"key":"name","ar":"الاسم","en":"Name","required":true},{"key":"phone","ar":"الهاتف","en":"Phone"},{"key":"address","ar":"العنوان","en":"Address"},{"key":"active","ar":"نشط","en":"Active","type":"boolean"}]},"warehouses":{"ar":"المخازن","en":"Warehouses","write":true,"fields":[{"key":"code","ar":"الكود","en":"Code","required":true},{"key":"name","ar":"الاسم","en":"Name","required":true},{"key":"branch_id","ar":"الفرع","en":"Branch","type":"select","reference":"branches","required":true},{"key":"active","ar":"نشط","en":"Active","type":"boolean"}]},"units":{"ar":"وحدات القياس","en":"Units","write":true,"fields":[{"key":"code","ar":"الكود","en":"Code","required":true},{"key":"name","ar":"الاسم","en":"Name","required":true},{"key":"dimension","ar":"نوع الوحدة","en":"Dimension","type":"select","required":true,"options":["COUNT","WEIGHT","VOLUME","LENGTH"]},{"key":"decimal_precision","ar":"الخانات العشرية","en":"Decimal places","type":"number","required":true,"min":0},{"key":"active","ar":"نشط","en":"Active","type":"boolean"}]},"conversions":{"ar":"تحويل الوحدات","en":"Unit conversions","write":true,"fields":[{"key":"from_unit_id","ar":"من وحدة","en":"From unit","type":"select","reference":"units","required":true},{"key":"to_unit_id","ar":"إلى وحدة","en":"To unit","type":"select","reference":"units","required":true},{"key":"factor","ar":"المعامل","en":"Factor","type":"number","required":true,"min":1e-12}]},"categories":{"ar":"التصنيفات","en":"Categories","write":true,"fields":[{"key":"code","ar":"الكود","en":"Code","required":true},{"key":"name","ar":"الاسم","en":"Name","required":true},{"key":"parent_id","ar":"التصنيف الرئيسي","en":"Parent category","type":"select","reference":"categories","required":false},{"key":"active","ar":"نشط","en":"Active","type":"boolean"}]},"suppliers":{"ar":"الموردون","en":"Suppliers","write":true,"fields":[{"key":"code","ar":"الكود","en":"Code","required":true},{"key":"name","ar":"الاسم","en":"Name","required":true},{"key":"phone","ar":"الهاتف","en":"Phone"},{"key":"email","ar":"البريد","en":"Email"},{"key":"address","ar":"العنوان","en":"Address"},{"key":"credit_limit","ar":"حد الائتمان","en":"Credit limit","type":"number","required":true,"min":0},{"key":"active","ar":"نشط","en":"Active","type":"boolean"}]},"customers":{"ar":"العملاء","en":"Customers","write":true,"fields":[{"key":"code","ar":"الكود","en":"Code","required":true},{"key":"name","ar":"الاسم","en":"Name","required":true},{"key":"phone","ar":"الهاتف","en":"Phone"},{"key":"email","ar":"البريد","en":"Email"},{"key":"address","ar":"العنوان","en":"Address"},{"key":"credit_limit","ar":"حد الائتمان","en":"Credit limit","type":"number","required":true,"min":0},{"key":"active","ar":"نشط","en":"Active","type":"boolean"},{"key":"group_code","ar":"مجموعة العميل","en":"Customer group"},{"key":"marketing_opt_in","ar":"موافقة العميل على التسويق","en":"Customer opted into marketing","type":"boolean","default":false}]},"accounts":{"ar":"دليل الحسابات","en":"Chart of accounts","write":true,"fields":[{"key":"code","ar":"الكود","en":"Code","required":true},{"key":"name","ar":"الاسم","en":"Name","required":true},{"key":"account_type","ar":"نوع الحساب","en":"Account type","type":"select","required":true,"options":["ASSET","LIABILITY","EQUITY","REVENUE","EXPENSE"]},{"key":"active","ar":"نشط","en":"Active","type":"boolean"}]},"analytical":{"ar":"الحسابات التحليلية","en":"Analytical accounts","write":true,"fields":[{"key":"code","ar":"الكود","en":"Code","required":true},{"key":"name","ar":"الاسم","en":"Name","required":true},{"key":"active","ar":"نشط","en":"Active","type":"boolean"}]},"taxes":{"ar":"الضرائب","en":"Taxes","write":true,"fields":[{"key":"code","ar":"الكود","en":"Code","required":true},{"key":"name","ar":"الاسم","en":"Name","required":true},{"key":"rate","ar":"النسبة","en":"Rate","type":"number","required":true,"min":0},{"key":"active","ar":"نشط","en":"Active","type":"boolean"}]},"banks":{"ar":"الحسابات البنكية","en":"Bank accounts","write":true,"fields":[{"key":"name","ar":"الاسم","en":"Name","required":true},{"key":"account_number","ar":"رقم الحساب","en":"Account number","required":true},{"key":"account_id","ar":"الحساب المحاسبي","en":"Ledger account","type":"select","reference":"accounts","required":true},{"key":"active","ar":"نشط","en":"Active","type":"boolean"}]},"assets":{"ar":"الأصول الثابتة","en":"Fixed assets","write":true,"fields":[{"key":"asset_number","ar":"رقم الأصل","en":"Asset number","required":true},{"key":"name","ar":"الاسم","en":"Name","required":true},{"key":"branch_id","ar":"الفرع","en":"Branch","type":"select","reference":"branches","required":true},{"key":"acquired_at","ar":"تاريخ الاقتناء","en":"Acquired on","type":"date","required":true},{"key":"cost","ar":"التكلفة","en":"Cost","type":"number","required":true,"min":0}]},"budgets":{"ar":"الموازنات","en":"Budgets","write":true,"fields":[{"key":"branch_id","ar":"الفرع","en":"Branch","type":"select","reference":"branches","required":true},{"key":"account_id","ar":"الحساب","en":"Account","type":"select","reference":"accounts","required":true},{"key":"period_start","ar":"من","en":"From","type":"date","required":true},{"key":"period_end","ar":"إلى","en":"To","type":"date","required":true},{"key":"amount","ar":"المبلغ","en":"Amount","type":"number","required":true,"min":0}]},"employees":{"ar":"الموظفون","en":"Employees","write":true,"fields":[{"key":"employee_number","ar":"رقم الموظف","en":"Employee number","required":true},{"key":"name","ar":"الاسم","en":"Name","required":true},{"key":"branch_id","ar":"الفرع","en":"Branch","type":"select","reference":"branches","required":true},{"key":"job_title","ar":"الوظيفة","en":"Job title"},{"key":"hired_at","ar":"تاريخ التعيين","en":"Hired on","type":"date","required":true},{"key":"salary","ar":"الراتب","en":"Salary","type":"number","required":true,"min":0},{"key":"active","ar":"نشط","en":"Active","type":"boolean"}]},"tables":{"ar":"طاولات المطعم","en":"Restaurant tables","write":true,"fields":[{"key":"code","ar":"الكود","en":"Code","required":true},{"key":"name","ar":"الاسم","en":"Name","required":true},{"key":"branch_id","ar":"الفرع","en":"Branch","type":"select","reference":"branches","required":true},{"key":"floor_name","ar":"الصالة","en":"Floor"},{"key":"seats","ar":"المقاعد","en":"Seats","type":"number","required":true,"min":1}]},"pricing":{"ar":"قواعد التسعير","en":"Pricing rules","write":true,"fields":[{"key":"name","ar":"الاسم","en":"Name","required":true},{"key":"branch_id","ar":"الفرع","en":"Branch","type":"select","reference":"branches","required":true},{"key":"rule_type","ar":"نوع القاعدة","en":"Rule type","type":"select","required":true,"options":["FIXED_PRICE","PERCENT_DISCOUNT","FIXED_DISCOUNT","MARGIN"]},{"key":"value","ar":"القيمة","en":"Value","type":"number","required":true,"min":0},{"key":"minimum_margin_percent","ar":"أقل هامش ربح %","en":"Minimum margin %","type":"number","required":true,"min":0},{"key":"priority","ar":"الأولوية","en":"Priority","type":"number","required":true,"min":0},{"key":"rounding_step","ar":"خطوة التقريب لأعلى — 0 للإيقاف","en":"Round up to step — 0 disables","type":"number","required":true,"min":0},{"key":"category_id","ar":"التصنيف","en":"Category","type":"select","reference":"categories","required":false},{"key":"active","ar":"نشط","en":"Active","type":"boolean"}]},"audit":{"ar":"سجل التدقيق","en":"Audit log","write":false,"fields":[{"key":"action","ar":"العملية","en":"Action"},{"key":"entity_type","ar":"النوع","en":"Entity"},{"key":"created_at","ar":"الوقت","en":"Time"}]},"balances":{"ar":"أرصدة المخزون","en":"Stock balances","write":false,"fields":[{"key":"product_id","ar":"المنتج","en":"Product","type":"select","reference":"products","required":true},{"key":"warehouse_id","ar":"المخزن","en":"Warehouse","type":"select","reference":"warehouses","required":true},{"key":"quantity","ar":"الرصيد","en":"Quantity","type":"number","required":true,"min":0},{"key":"reserved_quantity","ar":"المحجوز","en":"Reserved","type":"number","required":true,"min":0},{"key":"average_cost","ar":"متوسط التكلفة","en":"Average cost","type":"number","required":true,"min":0}]},"receipts":{"ar":"استلامات المشتريات","en":"Goods receipts","write":false,"fields":[{"key":"receipt_number","ar":"رقم الاستلام","en":"Receipt"},{"key":"supplier_id","ar":"المورد","en":"Supplier","type":"select","reference":"suppliers","required":true},{"key":"warehouse_id","ar":"المخزن","en":"Warehouse","type":"select","reference":"warehouses","required":true},{"key":"status","ar":"الحالة","en":"Status"},{"key":"received_at","ar":"الوقت","en":"Received"}]},"attendance":{"ar":"سجل الحضور","en":"Attendance","write":false,"fields":[{"key":"employee_id","ar":"الموظف","en":"Employee","type":"select","reference":"employees","required":true},{"key":"clock_in_at","ar":"الحضور","en":"Clock in"},{"key":"clock_out_at","ar":"الانصراف","en":"Clock out"}]},"leave":{"ar":"طلبات الإجازة","en":"Leave requests","write":false,"fields":[{"key":"employee_id","ar":"الموظف","en":"Employee","type":"select","reference":"employees","required":true},{"key":"leave_type","ar":"النوع","en":"Type"},{"key":"starts_on","ar":"من","en":"From","type":"date","required":true},{"key":"ends_on","ar":"إلى","en":"To","type":"date","required":true},{"key":"status","ar":"الحالة","en":"Status"}]},"payroll":{"ar":"كشوف الرواتب","en":"Payroll","write":false,"fields":[{"key":"employee_id","ar":"الموظف","en":"Employee","type":"select","reference":"employees","required":true},{"key":"period_start","ar":"من","en":"From","type":"date","required":true},{"key":"period_end","ar":"إلى","en":"To","type":"date","required":true},{"key":"gross_pay","ar":"الإجمالي","en":"Gross","type":"number","required":true,"min":0},{"key":"deductions","ar":"الخصومات","en":"Deductions","type":"number","required":true,"min":0},{"key":"net_pay","ar":"الصافي","en":"Net","type":"number","required":true,"min":0},{"key":"status","ar":"الحالة","en":"Status"}]},"journals":{"ar":"قيود اليومية","en":"Journal entries","write":false,"fields":[{"key":"entry_number","ar":"رقم القيد","en":"Entry"},{"key":"branch_id","ar":"الفرع","en":"Branch","type":"select","reference":"branches","required":true},{"key":"entry_date","ar":"التاريخ","en":"Date","type":"date","required":true},{"key":"memo","ar":"الوصف","en":"Memo"},{"key":"status","ar":"الحالة","en":"Status"}]},"customer-invoices":{"ar":"فواتير العملاء","en":"Customer invoices","write":false,"fields":[{"key":"invoice_number","ar":"الفاتورة","en":"Invoice"},{"key":"branch_id","ar":"الفرع","en":"Branch","type":"select","reference":"branches","required":true},{"key":"customer_id","ar":"العميل","en":"Customer","type":"select","reference":"customers","required":true},{"key":"total","ar":"الإجمالي","en":"Total","type":"number","required":true,"min":0},{"key":"paid_total","ar":"المدفوع","en":"Paid","type":"number","required":true,"min":0},{"key":"credit_total","ar":"إشعارات دائنة","en":"Credit notes","type":"number","required":true,"min":0},{"key":"status","ar":"الحالة","en":"Status"}]},"supplier-invoices":{"ar":"فواتير الموردين","en":"Supplier invoices","write":false,"fields":[{"key":"invoice_number","ar":"الفاتورة","en":"Invoice"},{"key":"branch_id","ar":"الفرع","en":"Branch","type":"select","reference":"branches","required":true},{"key":"supplier_id","ar":"المورد","en":"Supplier","type":"select","reference":"suppliers","required":true},{"key":"total","ar":"الإجمالي","en":"Total","type":"number","required":true,"min":0},{"key":"paid_total","ar":"المدفوع","en":"Paid","type":"number","required":true,"min":0},{"key":"credit_total","ar":"إشعارات دائنة","en":"Credit notes","type":"number","required":true,"min":0},{"key":"status","ar":"الحالة","en":"Status"}]}},"actions":{"purchase-return":{"ar":"مرتجع إلى المورد","en":"Return to supplier","history":"purchase-returns","fields":[{"key":"receiptItemId","ar":"بند الاستلام الأصلي","en":"Original receipt line","required":true,"reference":"receipt-items","type":"select"},{"key":"quantity","ar":"الكمية المرتجعة بوحدة الاستلام","en":"Returned quantity","required":true,"type":"number","min":0.000001},{"key":"creditAmount","ar":"قيمة إشعار المورد المعتمد","en":"Supplier credit note amount","required":true,"type":"number","min":0},{"key":"invoiceId","ar":"الفاتورة المراد تسويتها (اختياري)","en":"Invoice to credit (optional)","required":false,"reference":"open-supplier-invoices","type":"select"},{"key":"notes","ar":"سبب المرتجع","en":"Reason","required":true}],"noteAr":"يُخصم المخزون بالتكلفة الدفترية. أدخل قيمة إشعار المورد الفعلية؛ تُسوّى الفاتورة المختارة ويُحفظ الباقي كرصيد لدى المورد.","noteEn":"Stock is issued at book cost. Enter the actual supplier credit note; the selected invoice is reduced and excess remains supplier credit."},"supplier-credit-refund":{"ar":"تحصيل رصيد من المورد","en":"Receive supplier credit refund","history":"supplier-credits","fields":[{"key":"id","ar":"إشعار المورد","en":"Credit note","required":true,"reference":"supplier-credits","type":"select"},{"key":"amount","ar":"المبلغ المسترد","en":"Refund amount","required":true,"type":"number","min":0.0001},{"key":"method","ar":"طريقة التحصيل / السداد","en":"Payment method","required":true,"options":["CASH","CARD","BANK","WALLET"]}],"noteAr":"","noteEn":""},"bank-reconcile":{"ar":"مطابقة كشف البنك","en":"Reconcile bank statement","history":"bank-reconciliations","fields":[{"key":"branchId","ar":"الفرع","en":"Branch","required":true,"reference":"branches","type":"select"},{"key":"bankId","ar":"الحساب البنكي","en":"Bank account","required":true,"reference":"banks","type":"select"},{"key":"date","ar":"تاريخ الكشف","en":"Statement date","required":true,"type":"date"},{"key":"statementBalance","ar":"رصيد الكشف الفعلي","en":"Statement balance","required":true,"type":"number","min":-1000000000000,"default":0}],"noteAr":"تُعتمد المطابقة عند تساوي رصيد الكشف مع القيود المرحّلة حتى التاريخ المختار. لا تُنشأ قيود مصطنعة لإخفاء الفرق؛ أي قيد لاحق مؤثر يعيد المطابقة للمراجعة.","noteEn":"Completes only when the statement matches posted ledger entries. Later backdated entries reopen the reconciliation."},"reward-redeem":{"ar":"استبدال نقاط بمكافأة","en":"Redeem loyalty reward","history":"reward-coupons","fields":[{"key":"branchId","ar":"الفرع","en":"Branch","required":true,"reference":"branches","type":"select"},{"key":"customerId","ar":"العميل","en":"Customer","required":true,"reference":"customers","type":"select"},{"key":"rewardId","ar":"المكافأة","en":"Reward","required":true,"reference":"rewards","type":"select"}],"noteAr":"","noteEn":""},"reward-cancel":{"ar":"إلغاء مكافأة غير مستخدمة","en":"Cancel unused reward","history":"reward-coupons","fields":[{"key":"id","ar":"المكافأة","en":"Coupon","required":true,"reference":"coupons","type":"select"}],"noteAr":"","noteEn":""},"gift-issue":{"ar":"إصدار بطاقة هدية مدفوعة","en":"Issue funded gift card","history":"gift-cards","fields":[{"key":"branchId","ar":"الفرع","en":"Branch","required":true,"reference":"branches","type":"select"},{"key":"value","ar":"قيمة البطاقة","en":"Card value","required":true,"type":"number","min":0.0001},{"key":"method","ar":"طريقة التحصيل / السداد","en":"Payment method","required":true,"options":["CASH","CARD","BANK","WALLET"]},{"key":"expiresOn","ar":"تاريخ انتهاء اختياري","en":"Optional expiry","required":false,"type":"date"}],"noteAr":"تُسجّل القيمة كالتزام على المنشأة، ويؤثر التحصيل النقدي في ورديتك. يظهر الكود الكامل بعد الإصدار فقط؛ احتفظ به لتسليمه للعميل.","noteEn":"Records a liability and updates your drawer for cash funding. The full bearer code is shown on issuance; retain it for the customer."},"gift-toggle":{"ar":"تغيير حالة بطاقة هدية","en":"Change gift-card status","history":"gift-cards","fields":[{"key":"id","ar":"البطاقة","en":"Card","required":true,"reference":"gift-cards","type":"select"},{"key":"status","ar":"الحالة","en":"Status","required":true,"options":["ACTIVE","BLOCKED"]}],"noteAr":"","noteEn":""},"batch-enable":{"ar":"تفعيل تتبع التشغيلات","en":"Enable batch tracking","history":"inventory-batches","fields":[{"key":"productId","ar":"المنتج","en":"Product","required":true,"reference":"products","type":"select"}],"noteAr":"الأرصدة السابقة تُسجّل كتَشغيلة OPENING دون تاريخ انتهاء. راجع صلاحيتها قبل البيع. بعد التفعيل يلزم كود تشغيلة لكل وارد.","noteEn":"Existing stock becomes an OPENING lot without an expiry date. Review it before sales. Future receipts need a lot code."},"batch-receive":{"ar":"استلام تشغيلة","en":"Receive a batch","history":"inventory-batches","fields":[{"key":"warehouseId","ar":"المخزن","en":"Warehouse","required":true,"reference":"warehouses","type":"select"},{"key":"productId","ar":"المنتج","en":"Product","required":true,"reference":"products","type":"select"},{"key":"lotCode","ar":"كود التشغيلة","en":"Lot code","required":true},{"key":"expiresOn","ar":"الصلاحية (اختياري)","en":"Expiry (optional)","required":false,"type":"date"},{"key":"quantity","ar":"الكمية بوحدة المخزون","en":"Quantity in inventory units","required":true,"type":"number","min":0.000001},{"key":"unitCost","ar":"تكلفة وحدة المخزون","en":"Inventory unit cost","required":true,"type":"number","min":0}],"noteAr":"","noteEn":""},"batch-expiry":{"ar":"تحديد صلاحية تشغيلة","en":"Set lot expiry","history":"inventory-batches","fields":[{"key":"id","ar":"التشغيلة","en":"Lot","required":true,"reference":"batches","type":"select"},{"key":"expiresOn","ar":"تاريخ الانتهاء","en":"Expiry date","required":true,"type":"date"}],"noteAr":"","noteEn":""},"campaign-queue":{"ar":"تجهيز حملة للمشتركين","en":"Queue an opt-in campaign","history":"campaign-messages","fields":[{"key":"id","ar":"الحملة","en":"Campaign","required":true,"reference":"campaigns","type":"select"}],"noteAr":"يُختار العملاء الموافقون على التسويق فقط. التجهيز لا يرسل بريدًا؛ الإرسال يتم بزر مستقل بعد إعداد مزود البريد.","noteEn":"Includes only opted-in customers. Queueing does not send messages; dispatch separately after configuring email delivery."},"payroll-pay":{"ar":"تسجيل صرف راتب معتمد","en":"Record payroll payout","history":"payroll","fields":[{"key":"id","ar":"كشف الراتب","en":"Payroll","required":true,"reference":"approved-payroll","type":"select"},{"key":"method","ar":"طريقة التحصيل / السداد","en":"Payment method","required":true,"options":["CASH","CARD","BANK","WALLET"]}],"noteAr":"سجّل الدفع بعد تنفيذه فعليًا؛ لا يُرسل تحويل بنكي آلي. النقدي يحتاج وردية مفتوحة.","noteEn":"Record an actual payout. This does not initiate a bank transfer. Cash requires an open shift."},"stock-count":{"ar":"ترحيل جرد مخزني","en":"Post stock count","history":"stock-counts","fields":[{"key":"warehouseId","ar":"المخزن","en":"Warehouse","required":true,"type":"select","reference":"warehouses"},{"key":"productId","ar":"المنتج","en":"Product","required":true,"type":"select","reference":"products"},{"key":"expectedQuantity","ar":"الرصيد المتوقع قبل الجرد بوحدة المخزون","en":"Expected stock before count","required":true,"type":"number","min":0},{"key":"countedQuantity","ar":"الكمية المعدودة بوحدة المخزون","en":"Counted stock","required":true,"type":"number","min":0},{"key":"batchId","ar":"التشغيلة (للزيادة في منتج متتبع)","en":"Lot (for an increase in tracked stock)","required":false,"type":"select","reference":"batches"},{"key":"notes","ar":"سبب الفرق","en":"Reason","required":false}],"noteAr":"أدخل الرصيد الحالي من شاشة الأرصدة. إذا تغير الرصيد قبل الحفظ يُرفض الجرد حتى تراجعه. هذا الجرد يخص الرصيد العام دون مواقع تخزين أو متغيرات.","noteEn":"Enter the current expected balance. If it changes before posting, the count is rejected. Counts cover the default location and variant only."},"stock-reserve":{"ar":"حجز كمية مخزون","en":"Reserve stock","history":"stock-reservations","fields":[{"key":"warehouseId","ar":"المخزن","en":"Warehouse","required":true,"type":"select","reference":"warehouses"},{"key":"productId","ar":"المنتج","en":"Product","required":true,"type":"select","reference":"products"},{"key":"quantity","ar":"الكمية بوحدة المخزون","en":"Quantity in inventory units","required":true,"type":"number","min":0.000001},{"key":"reference","ar":"مرجع الحجز","en":"Reservation reference","required":true}],"noteAr":"","noteEn":""},"stock-release":{"ar":"تحرير حجز مخزون","en":"Release stock reservation","history":"stock-reservations","fields":[{"key":"id","ar":"الحجز","en":"Reservation","required":true,"type":"select","reference":"stock-reservations"}],"noteAr":"","noteEn":""},"reservation-create":{"ar":"حجز طاولة","en":"Reserve a table","history":"reservations","fields":[{"key":"tableId","ar":"الطاولة","en":"Table","required":true,"type":"select","reference":"tables"},{"key":"guestName","ar":"اسم الضيف","en":"Guest name","required":true},{"key":"guestPhone","ar":"الهاتف","en":"Phone","required":false},{"key":"partySize","ar":"عدد الأفراد","en":"Party size","required":true,"type":"number","min":1},{"key":"startsAt","ar":"بداية الحجز","en":"Reservation start","required":true,"type":"datetime-local"},{"key":"duration","ar":"مدة الحجز بالدقائق","en":"Duration in minutes","required":true,"type":"number","min":15}],"noteAr":"","noteEn":""},"reservation-cancel":{"ar":"تأكيد أو إلغاء حجز","en":"Confirm or cancel reservation","history":"reservations","fields":[{"key":"id","ar":"الحجز","en":"Reservation","required":true,"type":"select","reference":"open-reservations"},{"key":"status","ar":"الحالة","en":"Status","required":false,"options":["CONFIRMED","CANCELLED"]}],"noteAr":"","noteEn":""},"hr-checkin":{"ar":"تسجيل حضور","en":"Clock in","history":"attendance","fields":[{"key":"employeeId","ar":"الموظف","en":"Employee","required":true,"type":"select","reference":"employees"}],"noteAr":"","noteEn":""},"hr-checkout":{"ar":"تسجيل انصراف","en":"Clock out","history":"attendance","fields":[{"key":"employeeId","ar":"الموظف","en":"Employee","required":true,"type":"select","reference":"employees"}],"noteAr":"","noteEn":""},"leave-request":{"ar":"طلب إجازة","en":"Request leave","history":"leave","fields":[{"key":"employeeId","ar":"الموظف","en":"Employee","required":true,"type":"select","reference":"employees"},{"key":"leaveType","ar":"نوع الإجازة","en":"Leave type","required":true,"options":["ANNUAL","SICK","UNPAID","OTHER"]},{"key":"from","ar":"من","en":"From","required":true,"type":"date"},{"key":"to","ar":"إلى","en":"To","required":true,"type":"date"}],"noteAr":"","noteEn":""},"leave-decision":{"ar":"اعتماد الإجازات","en":"Leave approval","history":"leave","fields":[{"key":"id","ar":"طلب الإجازة","en":"Leave request","required":true,"type":"select","reference":"pending-leave"},{"key":"status","ar":"القرار","en":"Decision","required":true,"options":["APPROVED","REJECTED","CANCELLED"]}],"noteAr":"","noteEn":""},"payroll-run":{"ar":"إعداد راتب","en":"Prepare payroll","history":"payroll","fields":[{"key":"employeeId","ar":"الموظف","en":"Employee","required":true,"type":"select","reference":"employees"},{"key":"from","ar":"بداية الفترة","en":"Period start","required":true,"type":"date"},{"key":"to","ar":"نهاية الفترة","en":"Period end","required":true,"type":"date"},{"key":"deductions","ar":"الخصومات المدخلة","en":"Entered deductions","required":true,"type":"number","min":0}],"noteAr":"يُستخدم راتب الموظف المسجل كاملاً للفترة المختارة. لا يوجد احتساب تلقائي للتناسب أو الضرائب أو التأمينات؛ أدخل الخصومات المعتمدة يدويًا.","noteEn":"Uses the recorded salary for the selected period. Proration, taxes and insurance are not calculated automatically; enter approved deductions."},"payroll-approve":{"ar":"اعتماد كشف راتب","en":"Approve payroll","history":"payroll","fields":[{"key":"id","ar":"كشف الراتب","en":"Payroll","required":true,"type":"select","reference":"draft-payroll"}],"noteAr":"","noteEn":""},"journal":{"ar":"ترحيل قيد متوازن","en":"Post balanced journal","history":"journals","fields":[{"key":"branchId","ar":"الفرع","en":"Branch","required":true,"type":"select","reference":"branches"},{"key":"date","ar":"التاريخ","en":"Date","required":true,"type":"date"},{"key":"debitAccountId","ar":"الحساب المدين","en":"Debit account","required":true,"type":"select","reference":"accounts"},{"key":"creditAccountId","ar":"الحساب الدائن","en":"Credit account","required":true,"type":"select","reference":"accounts"},{"key":"amount","ar":"المبلغ","en":"Amount","required":true,"type":"number","min":0.0001},{"key":"memo","ar":"البيان","en":"Memo","required":true}],"noteAr":"","noteEn":""},"expense":{"ar":"تسجيل مصروف","en":"Record expense","history":"journals","fields":[{"key":"branchId","ar":"الفرع","en":"Branch","required":true,"type":"select","reference":"branches"},{"key":"date","ar":"التاريخ","en":"Date","required":true,"type":"date"},{"key":"debitAccountId","ar":"الحساب المدين","en":"Debit account","required":true,"type":"select","reference":"accounts"},{"key":"creditAccountId","ar":"الحساب الدائن","en":"Credit account","required":true,"type":"select","reference":"accounts"},{"key":"amount","ar":"المبلغ","en":"Amount","required":true,"type":"number","min":0.0001},{"key":"memo","ar":"البيان","en":"Memo","required":true}],"noteAr":"الحساب المدين مصروف، والحساب الدائن أصل نقدي أو بنكي. يُسجّل القيد المحاسبي؛ استخدام حساب النقدية النظامي يحدّث درج ورديتك المفتوحة أيضًا.","noteEn":"Debit an expense account and credit an asset account. This posts the ledger; using the system cash account also updates your open-shift drawer."},"income":{"ar":"تسجيل إيراد آخر","en":"Record other income","history":"journals","fields":[{"key":"branchId","ar":"الفرع","en":"Branch","required":true,"type":"select","reference":"branches"},{"key":"date","ar":"التاريخ","en":"Date","required":true,"type":"date"},{"key":"debitAccountId","ar":"الحساب المدين","en":"Debit account","required":true,"type":"select","reference":"accounts"},{"key":"creditAccountId","ar":"الحساب الدائن","en":"Credit account","required":true,"type":"select","reference":"accounts"},{"key":"amount","ar":"المبلغ","en":"Amount","required":true,"type":"number","min":0.0001},{"key":"memo","ar":"البيان","en":"Memo","required":true}],"noteAr":"الحساب المدين أصل نقدي أو بنكي والحساب الدائن إيراد. لا يمثل ذلك تحصيلًا تلقائيًا من بنك أو منصة.","noteEn":"Debit an asset and credit revenue. This does not initiate a bank or platform collection."},"customer-payment":{"ar":"تحصيل مديونية عميل","en":"Collect customer balance","history":"customer-invoices","fields":[{"key":"id","ar":"الفاتورة","en":"Invoice","required":true,"type":"select","reference":"open-customer-invoices"},{"key":"amount","ar":"المبلغ","en":"Amount","required":true,"type":"number","min":0.0001},{"key":"method","ar":"طريقة الدفع","en":"Payment method","required":true,"options":["CASH","CARD","BANK","WALLET"]},{"key":"reference","ar":"مرجع الدفع","en":"Payment reference","required":false}],"noteAr":"","noteEn":""},"supplier-payment":{"ar":"سداد فاتورة مورد","en":"Pay supplier invoice","history":"supplier-invoices","fields":[{"key":"id","ar":"الفاتورة","en":"Invoice","required":true,"type":"select","reference":"open-supplier-invoices"},{"key":"amount","ar":"المبلغ","en":"Amount","required":true,"type":"number","min":0.0001},{"key":"method","ar":"طريقة الدفع","en":"Payment method","required":true,"options":["CASH","CARD","BANK","WALLET"]},{"key":"reference","ar":"مرجع الدفع","en":"Payment reference","required":false}],"noteAr":"","noteEn":""},"supplier-invoice":{"ar":"تسجيل فاتورة مورد","en":"Record supplier invoice","history":"supplier-invoices","fields":[{"key":"branchId","ar":"الفرع","en":"Branch","required":true,"type":"select","reference":"branches"},{"key":"receiptId","ar":"الاستلام المرتبط (اختياري للمصروفات)","en":"Related receipt (optional for expenses)","required":false,"type":"select","reference":"receipts"},{"key":"supplierId","ar":"المورد","en":"Supplier","required":true,"type":"select","reference":"suppliers"},{"key":"number","ar":"رقم فاتورة المورد","en":"Supplier invoice number","required":true},{"key":"date","ar":"تاريخ الفاتورة","en":"Invoice date","required":true,"type":"date"},{"key":"amount","ar":"إجمالي الفاتورة","en":"Invoice total","required":true,"type":"number","min":0.0001},{"key":"taxAmount","ar":"ضريبة القيمة المضافة للمدخلات (اختياري)","en":"Input VAT amount (optional)","required":false,"type":"number","min":0}],"noteAr":"","noteEn":""}}};

  function newUuid() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') return window.crypto.randomUUID();
    return 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
      var r = (Math.random() * 16) | 0;
      var v = c === 'x' ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
  }

  var ALL_PERMISSIONS = [
    'system.admin','dashboard.view','sales.view','sales.create','sales.return','sales.discount','sales.import',
    'cash.view','cash.move','shifts.open','shifts.close',
    'products.view','products.create','products.edit','products.delete','products.archive','products.import','pricing.manage',
    'inventory.view','inventory.receive','inventory.issue','inventory.adjust','inventory.count','inventory.settings',
    'transfers.view','transfers.create','transfers.approve','transfers.dispatch','transfers.receive',
    'purchases.view','purchases.create','purchases.approve','purchases.receive','purchases.pay',
    'customers.view','customers.manage','suppliers.view','suppliers.manage',
    'accounting.view','accounting.journal','accounting.post','accounting.manage','accounting.reconcile',
    'reports.view','reports.export','audit.view',
    'hr.view','hr.manage','payroll.manage',
    'restaurant.tables','restaurant.orders','restaurant.kitchen','restaurant.delivery','restaurant.recipes',
    'online.view','online.create','online.prepare','online.dispatch','online.deliver','online.return','online.couriers','online.finance','online.print','online.import',
    'sales_portal.use','operations.view','operations.manage',
    'support.view','support.create','support.reply','support.manage','support.assign','support.approve',
    'settings.view','settings.manage','users.view','users.manage',
    'backend.view','backend.manage','backend.users','backend.audit','backend.backup','backend.maintenance'
  ];

  var BRANCH_MAIN = '11111111-1111-4111-8111-111111111111';
  var BRANCH_ZAMALEK = '11111111-1111-4111-8111-111111111112';
  var WH_MAIN = '22222222-2222-4222-8222-222222222221';
  var WH_ZAMALEK = '22222222-2222-4222-8222-222222222222';
  var UNIT_PCS = '33333333-3333-4333-8333-333333333331';
  var UNIT_KG = '33333333-3333-4333-8333-333333333332';
  var ADMIN_ID = '44444444-4444-4444-8444-444444444444';
  var CASHIER_ID = '44444444-4444-4444-8444-444444444445';
  var SHIFT_ID = '55555555-5555-4555-8555-555555555555';
  var REG_ID = '66666666-6666-4666-8666-666666666661';
  var REG_ID_2 = '66666666-6666-4666-8666-666666666662';
  var CAT_PHONES = '70000000-0000-4000-8000-000000000001';
  var CAT_ACC = '70000000-0000-4000-8000-000000000002';
  var CAT_REST = '70000000-0000-4000-8000-000000000003';
  var SUP_1 = '71000000-0000-4000-8000-000000000001';
  var ACC_CASH = '72000000-0000-4000-8000-000000000001';
  var ACC_BANK = '72000000-0000-4000-8000-000000000002';
  var ACC_AR = '72000000-0000-4000-8000-000000000003';
  var ACC_AP = '72000000-0000-4000-8000-000000000004';
  var ACC_REV = '72000000-0000-4000-8000-000000000005';
  var ACC_COGS = '72000000-0000-4000-8000-000000000006';
  var ACC_EXP = '72000000-0000-4000-8000-000000000007';
  var ACC_EQ = '72000000-0000-4000-8000-000000000008';
  var BANK_1 = '73000000-0000-4000-8000-000000000001';
  var EMP_1 = '74000000-0000-4000-8000-000000000001';
  var EMP_2 = '74000000-0000-4000-8000-000000000002';
  var COUR_1 = '75000000-0000-4000-8000-000000000001';
  var TKT_1 = '76000000-0000-4000-8000-000000000001';

  var PROD_1 = '77777777-7777-4777-8777-777777777701';
  var PROD_2 = '77777777-7777-4777-8777-777777777702';
  var PROD_3 = '77777777-7777-4777-8777-777777777703';
  var PROD_4 = '77777777-7777-4777-8777-777777777704';
  var PROD_5 = '77777777-7777-4777-8777-777777777705';
  var PROD_6 = '77777777-7777-4777-8777-777777777706';

  var CUST_1 = '88888888-8888-4888-8888-888888888801';
  var CUST_2 = '88888888-8888-4888-8888-888888888802';
  var TBL_1 = '99999999-9999-4999-8999-999999999901';
  var TBL_2 = '99999999-9999-4999-8999-999999999902';
  var TBL_3 = '99999999-9999-4999-8999-999999999903';
  var MOD_1 = '9a000000-0000-4000-8000-000000000001';
  var MOD_2 = '9a000000-0000-4000-8000-000000000002';

  function defaultState() {
    var nowIso = new Date().toISOString();
    var today = nowIso.slice(0, 10);
    var days = [];
    for (var i = 6; i >= 0; i--) {
      var d = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
      days.push({ day: d, total: [14250, 18900, 16400, 22150, 19800, 26400, 31250][6 - i] });
    }
    var sale1Id = 'cccccccc-cccc-4ccc-8ccc-cccccccccc01';
    var sale2Id = 'cccccccc-cccc-4ccc-8ccc-cccccccccc02';

    return {
      loggedIn: true,
      customerLoggedIn: true,
      customerPhone: '+201012345678',
      backendAccess: { enabled: false, unlocked: true, sessionDurationMinutes: 30 },
      maintenance: { enabled: false, message: 'الموقع تحت الصيانة مؤقتًا. سنعود للعمل قريبًا.' },
      actor: {
        id: ADMIN_ID,
        username: 'admin',
        displayName: 'مدير النظام',
        email: 'admin@nexus-pos.com',
        branchId: null,
        permissions: ALL_PERMISSIONS
      },
      preferences: { theme: 'dark' },
      appSettings: {
        company: 'Nexus ERP POS',
        legalName: 'Nexus Enterprise Solutions',
        phone: '+20 100 000 0000',
        email: 'info@nexus-pos.com',
        address: 'القاهرة — الفرع الرئيسي',
        receiptFooter: 'شكراً لزيارتكم — Nexus POS',
        systemMode: 'hybrid',
        currency: 'EGP',
        allowCredit: true,
        customerRequired: false,
        maxDiscount: 50,
        printAfterSale: false,
        holdSales: true,
        barcodeAutoFocus: true,
        tax: 14,
        allowNegativeStock: false
      },
      branches: [
        { id: BRANCH_MAIN, code: 'MAIN', name: 'الفرع الرئيسي — مدينة نصر', phone: '+20222740001', address: 'شارع عباس العقاد، مدينة نصر', active: true },
        { id: BRANCH_ZAMALEK, code: 'ZMLK', name: 'فرع الزمالك', phone: '+20227350002', address: 'شارع 26 يوليو، الزمالك', active: true }
      ],
      warehouses: [
        { id: WH_MAIN, branchId: BRANCH_MAIN, branch_id: BRANCH_MAIN, code: 'WH-MAIN', name: 'المخزن الرئيسي', active: true },
        { id: WH_ZAMALEK, branchId: BRANCH_ZAMALEK, branch_id: BRANCH_ZAMALEK, code: 'WH-ZMLK', name: 'مخزن الزمالك', active: true }
      ],
      units: [
        { id: UNIT_PCS, code: 'pcs', name: 'قطعة', dimension: 'COUNT', decimalPrecision: 0, decimal_precision: 0, active: true },
        { id: UNIT_KG, code: 'kg', name: 'كيلوجرام', dimension: 'WEIGHT', decimalPrecision: 3, decimal_precision: 3, active: true }
      ],
      categories: [
        { id: CAT_PHONES, code: 'CAT-PHONES', name: 'الهواتف الذكية', parent_id: null, active: true },
        { id: CAT_ACC, code: 'CAT-ACC', name: 'الإكسسوارات', parent_id: null, active: true },
        { id: CAT_REST, code: 'CAT-REST', name: 'المشروبات والمطعم', parent_id: null, active: true }
      ],
      suppliers: [
        { id: SUP_1, code: 'SUP-001', name: 'المتحدة للتوريدات والتجارة', phone: '+201000112233', email: 'sales@united-supply.com', address: 'القاهرة', credit_limit: 500000, active: true }
      ],
      products: [
        { id: PROD_1, sku: 'IPH-16-PRO', name: 'iPhone 16 Pro 256GB Titanium', categoryId: CAT_PHONES, categoryName: 'الهواتف الذكية', inventoryUnitId: UNIT_PCS, salesUnitId: UNIT_PCS, purchaseUnitId: UNIT_PCS, salesUnitCode: 'pcs', salesUnitName: 'قطعة', price: 62500, cost: 54000, taxRate: 14, hasPrice: true, stock: 14, minStock: 5, reorderLevel: 8, trackInventory: true, trackBatches: false, bundleEnabled: false, bundleComponents: [], barcodes: ['622100000101'], barcode: '622100000101', archivedAt: null, deviceDetails: { type: 'PHONE', brand: 'Apple', condition: 'NEW', color: 'Desert Titanium', storageGb: '256', imei1: '356789012345678', serial: 'F2L9988771' } },
        { id: PROD_2, sku: 'AIRPODS-PRO2', name: 'AirPods Pro (2nd Gen) USB-C', categoryId: CAT_ACC, categoryName: 'الإكسسوارات', inventoryUnitId: UNIT_PCS, salesUnitId: UNIT_PCS, purchaseUnitId: UNIT_PCS, salesUnitCode: 'pcs', salesUnitName: 'قطعة', price: 11800, cost: 9200, taxRate: 14, hasPrice: true, stock: 28, minStock: 10, reorderLevel: 15, trackInventory: true, trackBatches: false, bundleEnabled: false, bundleComponents: [], barcodes: ['622100000102'], barcode: '622100000102', archivedAt: null, deviceDetails: { brand: 'Apple', condition: 'NEW' } },
        { id: PROD_3, sku: 'SAM-S24-U', name: 'Samsung Galaxy S24 Ultra 512GB', categoryId: CAT_PHONES, categoryName: 'الهواتف الذكية', inventoryUnitId: UNIT_PCS, salesUnitId: UNIT_PCS, purchaseUnitId: UNIT_PCS, salesUnitCode: 'pcs', salesUnitName: 'قطعة', price: 58900, cost: 50500, taxRate: 14, hasPrice: true, stock: 9, minStock: 4, reorderLevel: 6, trackInventory: true, trackBatches: false, bundleEnabled: false, bundleComponents: [], barcodes: ['622100000103'], barcode: '622100000103', archivedAt: null, deviceDetails: { type: 'PHONE', brand: 'Samsung', condition: 'NEW', color: 'Titanium Gray', storageGb: '512', imei1: '358901234567890', serial: 'R5CW442100' } },
        { id: PROD_4, sku: 'ANK-GAN-65W', name: 'شاحن سريع Anker Prime 65W GaN', categoryId: CAT_ACC, categoryName: 'الإكسسوارات', inventoryUnitId: UNIT_PCS, salesUnitId: UNIT_PCS, purchaseUnitId: UNIT_PCS, salesUnitCode: 'pcs', salesUnitName: 'قطعة', price: 2150, cost: 1450, taxRate: 14, hasPrice: true, stock: 3, minStock: 8, reorderLevel: 12, trackInventory: true, trackBatches: false, bundleEnabled: false, bundleComponents: [], barcodes: ['622100000104'], barcode: '622100000104', archivedAt: null, deviceDetails: { brand: 'Anker', condition: 'NEW' } },
        { id: PROD_5, sku: 'CAFE-ESP-DBL', name: 'إسبريسو دبل شوت مختص', categoryId: CAT_REST, categoryName: 'المشروبات والمطعم', inventoryUnitId: UNIT_PCS, salesUnitId: UNIT_PCS, purchaseUnitId: UNIT_PCS, salesUnitCode: 'pcs', salesUnitName: 'قطعة', price: 95, cost: 28, taxRate: 14, hasPrice: true, stock: 120, minStock: 20, reorderLevel: 40, trackInventory: true, trackBatches: false, bundleEnabled: false, bundleComponents: [], barcodes: ['622100000105'], barcode: '622100000105', archivedAt: null, deviceDetails: {} },
        { id: PROD_6, sku: 'REST-BURGER', name: 'وجبة برجر أنجوس مشوي بالجبنة', categoryId: CAT_REST, categoryName: 'المشروبات والمطعم', inventoryUnitId: UNIT_PCS, salesUnitId: UNIT_PCS, purchaseUnitId: UNIT_PCS, salesUnitCode: 'pcs', salesUnitName: 'قطعة', price: 285, cost: 135, taxRate: 14, hasPrice: true, stock: 65, minStock: 15, reorderLevel: 25, trackInventory: true, trackBatches: false, bundleEnabled: false, bundleComponents: [], barcodes: ['622100000106'], barcode: '622100000106', archivedAt: null, deviceDetails: {} }
      ],
      modifiers: [
        { id: MOD_1, product_id: PROD_6, name: 'جبنة شيدر إضافية', price_delta: 35, priceDelta: 35, active: true },
        { id: MOD_2, product_id: PROD_5, name: 'حليب لوز / شوفان', price_delta: 25, priceDelta: 25, active: true }
      ],
      customers: [
        { id: CUST_1, code: 'CUST-001', name: 'أحمد محمود الشناوي', phone: '+201012345678', email: 'ahmed@client.com', address: 'مدينة نصر، القاهرة', credit_limit: 25000, group_code: 'VIP', marketing_opt_in: true, active: true },
        { id: CUST_2, code: 'CUST-002', name: 'سارة نبيل فوزي', phone: '+201123456789', email: 'sara@client.com', address: 'المعادي، القاهرة', credit_limit: 15000, group_code: 'REGULAR', marketing_opt_in: true, active: true }
      ],
      tables: [
        { id: TBL_1, branchId: BRANCH_MAIN, branch_id: BRANCH_MAIN, code: 'T-01', name: 'طاولة 1 — التراس', floor_name: 'التراس', seats: 4, status: 'OCCUPIED' },
        { id: TBL_2, branchId: BRANCH_MAIN, branch_id: BRANCH_MAIN, code: 'T-02', name: 'طاولة 2 — الصالة', floor_name: 'الصالة', seats: 2, status: 'AVAILABLE' },
        { id: TBL_3, branchId: BRANCH_MAIN, branch_id: BRANCH_MAIN, code: 'T-03', name: 'طاولة 3 — VIP', floor_name: 'VIP', seats: 6, status: 'AVAILABLE' }
      ],
      restaurantOrders: [
        {
          id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa01',
          branchId: BRANCH_MAIN,
          orderNumber: 'RST-1042',
          orderType: 'DINE_IN',
          status: 'PREPARING',
          total: 380,
          tableId: TBL_1,
          tableName: 'طاولة 1 — التراس',
          customerId: null,
          saleId: null,
          saleNumber: null,
          createdAt: new Date(Date.now() - 18 * 60000).toISOString(),
          items: [
            { productId: PROD_6, sku: 'REST-BURGER', name: 'وجبة برجر أنجوس مشوي بالجبنة', quantity: 1, unitPrice: 285, modifiers: [] },
            { productId: PROD_5, sku: 'CAFE-ESP-DBL', name: 'إسبريسو دبل شوت مختص', quantity: 1, unitPrice: 95, modifiers: [] }
          ]
        }
      ],
      onlineOrders: [
        {
          id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb01',
          order_number: 'ONL-2081',
          branch_id: BRANCH_MAIN,
          warehouse_id: WH_MAIN,
          customer_name: 'محمد طارق عبد العزيز',
          customer_phone: '+201098765432',
          address: 'شارع عباس العقاد، مدينة نصر، القاهرة',
          delivery_mode: 'DELIVERY',
          platform: 'WEBSITE',
          external_reference: 'WEB-99102',
          status: 'CONFIRMED',
          shipping_total: 75,
          subtotal: 11800,
          total: 13527,
          version: 1,
          courier_id: null,
          courier_name: null,
          courier_phone: null,
          sale_id: null,
          notes: 'التوصيل بعد الساعة 5 مساءً',
          notifications_opt_in: true,
          created_at: new Date(Date.now() - 45 * 60000).toISOString(),
          items: [{ product_id: PROD_2, product_name: 'AirPods Pro (2nd Gen) USB-C', name: 'AirPods Pro (2nd Gen) USB-C', quantity: 1, unit_price: 11800, device_identity: {} }],
          events: [{ id: newUuid(), action: 'CREATED', notes: 'تم تسجيل الطلب', created_at: new Date(Date.now() - 45 * 60000).toISOString(), actor_name: 'مدير النظام' }]
        }
      ],
      couriers: [
        { id: COUR_1, name: 'كابتن كريم عادل', phone: '+201011122233', branch_id: BRANCH_MAIN, active: true, balance: 13527 }
      ],
      courierTransactions: [],
      sales: [
        {
          id: sale1Id,
          saleNumber: 'INV-2026-0891',
          branchId: BRANCH_MAIN,
          branchName: 'الفرع الرئيسي — مدينة نصر',
          warehouseId: WH_MAIN,
          customerId: CUST_1,
          customerName: 'أحمد محمود الشناوي',
          channel: 'POS',
          subtotal: 11800,
          discountTotal: 0,
          taxTotal: 1652,
          tipTotal: 0,
          shippingTotal: 0,
          total: 13452,
          status: 'COMPLETED',
          notes: '',
          completedAt: new Date(Date.now() - 7200000).toISOString(),
          payments: [{ method: 'CARD', amount: 13452, reference: 'POS-VISA-4410' }],
          items: [{ saleItemId: 'cd000000-0000-4000-8000-000000000001', productId: PROD_2, name: 'AirPods Pro (2nd Gen) USB-C', sku: 'AIRPODS-PRO2', unit: 'قطعة', unitId: UNIT_PCS, quantity: 1, unitPrice: 11800, discount: 0, taxRate: 14, total: 13452 }]
        },
        {
          id: sale2Id,
          saleNumber: 'INV-2026-0892',
          branchId: BRANCH_MAIN,
          branchName: 'الفرع الرئيسي — مدينة نصر',
          warehouseId: WH_MAIN,
          customerId: null,
          customerName: 'عميل نقدي / Cash customer',
          channel: 'POS',
          subtotal: 15612,
          discountTotal: 0,
          taxTotal: 2186,
          tipTotal: 0,
          shippingTotal: 0,
          total: 17798,
          status: 'COMPLETED',
          notes: '',
          completedAt: new Date(Date.now() - 3600000).toISOString(),
          payments: [{ method: 'CASH', amount: 17798, reference: null }],
          items: [{ saleItemId: 'cd000000-0000-4000-8000-000000000002', productId: PROD_4, name: 'شاحن سريع Anker Prime 65W GaN', sku: 'ANK-GAN-65W', unit: 'قطعة', unitId: UNIT_PCS, quantity: 2, unitPrice: 2150, discount: 0, taxRate: 14, total: 4902 }]
        }
      ],
      returns: [],
      shifts: [
        {
          id: SHIFT_ID,
          cashRegisterId: REG_ID,
          status: 'OPEN',
          userId: ADMIN_ID,
          cashierName: 'مدير النظام',
          branchId: BRANCH_MAIN,
          branchName: 'الفرع الرئيسي — مدينة نصر',
          registerName: 'الخزينة الرئيسية #1',
          openedAt: new Date(Date.now() - 4 * 3600000).toISOString(),
          closedAt: null,
          openingCash: 5000,
          expectedCash: 22798,
          actualCash: null,
          variance: null,
          hasReport: false,
          movements: [{ type: 'SALE', source: 'sale', count: 1, amount: 17798 }],
          report: null
        }
      ],
      registers: [
        { id: REG_ID, branchId: BRANCH_MAIN, code: 'REG-1', name: 'الخزينة الرئيسية #1' },
        { id: REG_ID_2, branchId: BRANCH_ZAMALEK, code: 'REG-2', name: 'خزينة فرع الزمالك #1' }
      ],
      transfers: [],
      purchaseOrders: [],
      inventoryMovements: [
        { id: newUuid(), createdAt: new Date(Date.now() - 10800000).toISOString(), productId: PROD_1, productName: 'iPhone 16 Pro 256GB Titanium', warehouseId: WH_MAIN, warehouseName: 'المخزن الرئيسي', movementType: 'OPENING', baseQuantity: 14, unitCost: 54000, notes: 'رصيد افتتاحي' }
      ],
      walletTransfers: [
        { id: newUuid(), provider: 'INSTAPAY', merchant_phone: '01000000000', sender_phone: '01012345678', amount: 2150, reference_number: 'IP-982341', status: 'CONFIRMED', pos_sale_number: 'INV-2026-0891', verified_at: new Date(Date.now() - 3600000).toISOString(), verified_by_name: 'مدير النظام', created_at: new Date(Date.now() - 4000000).toISOString() }
      ],
      supportTickets: [
        {
          id: TKT_1, ticketNumber: '1', reference: 'SR-000001', branchId: BRANCH_ZAMALEK, branchName: 'فرع الزمالك',
          subject: 'طلب تفعيل طابعة الفواتير الحرارية بفرع الزمالك', category: 'TECHNICAL', priority: 'IMPORTANT',
          status: 'OPEN', description: 'يرجى ضبط إعدادات الطابعة الحرارية 80mm على جهاز الكاشير.', requiresApproval: false,
          createdBy: CASHIER_ID, creatorName: 'كاشير فرع الزمالك', assignedTo: ADMIN_ID, assigneeName: 'مدير النظام',
          approvedBy: null, approverName: null, approvalNote: null,
          createdAt: new Date(Date.now() - 7200000).toISOString(), updatedAt: new Date(Date.now() - 3600000).toISOString(),
          dueAt: new Date(Date.now() + 14400000).toISOString(), firstResponseAt: null, resolvedAt: null,
          messages: [{ id: newUuid(), message: 'يرجى ضبط إعدادات الطابعة الحرارية 80mm على جهاز الكاشير.', messageType: 'USER', createdAt: new Date(Date.now() - 7200000).toISOString(), authorId: CASHIER_ID, authorName: 'كاشير فرع الزمالك', attachments: [] }],
          events: [{ id: newUuid(), eventType: 'CREATED', previousValue: null, nextValue: 'OPEN', note: null, createdAt: new Date(Date.now() - 7200000).toISOString(), actorId: CASHIER_ID, actorName: 'كاشير فرع الزمالك' }]
        }
      ],
      users: [
        { id: ADMIN_ID, username: 'admin', displayName: 'مدير النظام', email: 'admin@nexus-pos.com', active: true, branchId: null, branchName: null, lastLoginAt: nowIso, googleLinked: true, permissions: ALL_PERMISSIONS, grants: [] },
        { id: CASHIER_ID, username: 'cashier_nasr', displayName: 'كاشير مدينة نصر', email: 'cashier@nexus-pos.com', active: true, branchId: BRANCH_MAIN, branchName: 'الفرع الرئيسي — مدينة نصر', lastLoginAt: new Date(Date.now() - 5400000).toISOString(), googleLinked: false, permissions: ['dashboard.view', 'sales.view', 'sales.create', 'cash.view', 'shifts.open', 'shifts.close', 'restaurant.orders', 'restaurant.tables'], grants: [] }
      ],
      devices: [
        { id: newUuid(), device_fingerprint: 'DEV-MAIN-TERMINAL-01', device_name: 'جهاز الكاشير الرئيسي', browser: 'Chrome', os: 'Windows', ip_address: '192.168.1.10', status: 'active', duration_days: 0, activated_at: nowIso, expires_at: null, last_seen_at: nowIso, last_user_username: 'admin', last_user_display_name: 'مدير النظام', last_user_role: 'مدير النظام (System Administrator)' }
      ],
      accounts: [
        { id: ACC_CASH, code: '1010', name: 'النقدية بالخزينة', account_type: 'ASSET', active: true },
        { id: ACC_BANK, code: '1020', name: 'الحسابات البنكية', account_type: 'ASSET', active: true },
        { id: ACC_AR, code: '1200', name: 'ذمم العملاء', account_type: 'ASSET', active: true },
        { id: ACC_AP, code: '2100', name: 'ذمم الموردين', account_type: 'LIABILITY', active: true },
        { id: ACC_EQ, code: '3000', name: 'رأس المال', account_type: 'EQUITY', active: true },
        { id: ACC_REV, code: '4000', name: 'إيرادات المبيعات', account_type: 'REVENUE', active: true },
        { id: ACC_COGS, code: '5000', name: 'تكلفة البضاعة المباعة', account_type: 'EXPENSE', active: true },
        { id: ACC_EXP, code: '5200', name: 'المصروفات التشغيلية', account_type: 'EXPENSE', active: true }
      ],
      banks: [
        { id: BANK_1, name: 'البنك التجاري الدولي CIB', account_number: '1000-4455-8821', account_id: ACC_BANK, active: true }
      ],
      employees: [
        { id: EMP_1, employee_number: 'EMP-001', name: 'كريم محمد سعيد', branch_id: BRANCH_MAIN, job_title: 'مسؤول مبيعات', hired_at: '2025-02-01', salary: 9500, active: true },
        { id: EMP_2, employee_number: 'EMP-002', name: 'نورهان حسام الدين', branch_id: BRANCH_ZAMALEK, job_title: 'محاسب مالي', hired_at: '2025-05-15', salary: 12000, active: true }
      ],
      customerReviews: [
        { id: newUuid(), rating: 5, comment: 'تجربة ممتازة وسرعة في إصدار الفاتورة والضمان.', status: 'APPROVED', sale_number: 'INV-2026-0891', customer_name: 'أحمد محمود الشناوي', branch_name: 'الفرع الرئيسي — مدينة نصر', created_at: new Date(Date.now() - 86400000).toISOString(), reviewed_at: nowIso }
      ],
      reservations: [
        { id: newUuid(), token: 'demo', guest_name: 'عمر خالد', guest_phone: '+201055544332', branch_id: BRANCH_MAIN, table_id: TBL_3, party_size: 4, reserved_at: new Date(Date.now() + 7200000).toISOString(), ends_at: new Date(Date.now() + 14400000).toISOString(), status: 'CONFIRMED' }
      ],
      operationsData: {
        governments: [{ id: '1', name: 'القاهرة' }, { id: '2', name: 'الجيزة' }, { id: '3', name: 'الإسكندرية' }],
        areas: [
          { id: '101', parent_id: '1', name: 'مدينة نصر' }, { id: '102', parent_id: '1', name: 'المعادي' }, { id: '103', parent_id: '1', name: 'الزمالك' },
          { id: '201', parent_id: '2', name: 'الدقي' }, { id: '202', parent_id: '2', name: 'الشيخ زايد' }, { id: '301', parent_id: '3', name: 'سموحة' }
        ],
        rates: [{ id: newUuid(), government_id: '1', government: 'القاهرة', area_id: '101', area: 'مدينة نصر', amount: 65, active: true, version: 1 }],
        inspections: [],
        verifications: [],
        warranties: [],
        serviceCases: [],
        commissionRules: [{ user_id: ADMIN_ID, mode: 'FIXED', value: 50, active: true }],
        alertSettings: { draft_hours: 4, prepare_hours: 6, shipping_hours: 48, return_hours: 72 }
      },
      turboSettings: { configured: true, clientCode: 'NX-TURBO-01', webhookConfigured: true, baseUrl: 'https://platform.turbo.info/external-api/' },
      resourcesData: {
        journals: [
          { id: newUuid(), entry_number: 'JE-2026-001', branch_id: BRANCH_MAIN, entry_date: today, memo: 'قيد مبيعات يومية معتمد', status: 'POSTED' }
        ],
        'customer-invoices': [
          { id: newUuid(), invoice_number: 'AR-2026-001', branch_id: BRANCH_MAIN, customer_id: CUST_1, total: 13452, paid_total: 13452, credit_total: 0, status: 'PAID' }
        ],
        'supplier-invoices': [
          { id: newUuid(), invoice_number: 'AP-2026-001', branch_id: BRANCH_MAIN, supplier_id: SUP_1, total: 92000, paid_total: 50000, credit_total: 0, status: 'PARTIAL' }
        ],
        taxes: [{ id: newUuid(), code: 'VAT14', name: 'ضريبة القيمة المضافة 14%', rate: 14, active: true }],
        'loyalty-programs': [{ id: newUuid(), branch_id: BRANCH_MAIN, name: 'نقاط ولاء Nexus', points_per_currency: 1, active: true }],
        'loyalty-rewards': [{ id: newUuid(), branch_id: BRANCH_MAIN, name: 'قسيمة خصم 200 ج.م', points_cost: 2000, discount_amount: 200, active: true }],
        'gift-cards': [{ id: newUuid(), branch_id: BRANCH_MAIN, masked_code: 'GIFT-****-****-8812', initial_amount: 1000, balance: 1000, expires_on: '2027-12-31', active: true, created_at: today }],
        audit: [
          { id: newUuid(), action: 'LOGIN_SUCCEEDED', entity_type: 'user', username: 'admin', created_at: nowIso },
          { id: newUuid(), action: 'SALE_COMPLETED', entity_type: 'sale', username: 'admin', created_at: new Date(Date.now() - 3600000).toISOString() }
        ]
      },
      dailySales: days,
      notifications: [
        { id: newUuid(), severity: 'WARNING', title: 'تنبيه مخزون منخفض', body: 'شاحن Anker Prime 65W GaN وصل إلى 3 قطع (أقل من حد الأمان 8).', createdAt: new Date(Date.now() - 1800000).toISOString(), readAt: null },
        { id: newUuid(), severity: 'INFO', title: 'تحديث النظام مكتمل', body: 'جميع ضوابط الأمان والصلاحيات والتدقيق مفعّلة بنجاح.', createdAt: new Date(Date.now() - 5400000).toISOString(), readAt: null }
      ],
      saleCounter: 893,
      orderCounter: 1043,
      returnCounter: 101,
      transferCounter: 201,
      poCounter: 301,
      ticketCounter: 2,
      lastBackupAt: null
    };
  }

  function loadState() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return JSON.parse(raw);
    } catch (e) {}
    var s = defaultState();
    saveState(s);
    return s;
  }

  function saveState(s) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(s)); } catch (e) {}
  }

  function jsonResponse(data, status) {
    return new Response(JSON.stringify(data), {
      status: status || 200,
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }
    });
  }

  function buildLookups(state) {
    return {
      branches: state.branches.map(function (b) { return { id: b.id, name: b.name }; }),
      warehouses: state.warehouses.map(function (w) { return { id: w.id, name: w.name }; }),
      units: state.units.map(function (u) { return { id: u.id, name: u.name }; }),
      categories: state.categories.map(function (c) { return { id: c.id, name: c.name }; }),
      suppliers: state.suppliers.map(function (s) { return { id: s.id, name: s.name }; }),
      customers: state.customers.map(function (c) { return { id: c.id, name: c.name }; }),
      products: state.products.map(function (p) { return { id: p.id, name: p.name }; }),
      tables: state.tables.map(function (t) { return { id: t.id, name: t.name }; }),
      accounts: state.accounts.map(function (a) { return { id: a.id, name: a.code + ' — ' + a.name }; }),
      banks: state.banks.map(function (b) { return { id: b.id, name: b.name }; }),
      employees: state.employees.map(function (e) { return { id: e.id, name: e.name }; }),
      'open-reservations': state.reservations.filter(function (r) { return r.status !== 'CANCELLED'; }).map(function (r) { return { id: r.id, name: r.guest_name + ' (' + r.status + ')' }; }),
      'open-customer-invoices': (state.resourcesData['customer-invoices'] || []).map(function (r) { return { id: r.id, name: r.invoice_number }; }),
      'open-supplier-invoices': (state.resourcesData['supplier-invoices'] || []).map(function (r) { return { id: r.id, name: r.invoice_number }; }),
      'loyalty-rewards': (state.resourcesData['loyalty-rewards'] || []).map(function (r) { return { id: r.id, name: r.name }; }),
      campaigns: (state.resourcesData.campaigns || []).map(function (r) { return { id: r.id, name: r.name }; }),
      applicants: (state.resourcesData.applicants || []).map(function (r) { return { id: r.id, name: r.name }; }),
      recipes: (state.resourcesData.recipes || []).map(function (r) { return { id: r.id, name: r.id }; }),
      receipts: (state.resourcesData.receipts || []).map(function (r) { return { id: r.id, name: r.receipt_number || r.id }; }),
      'stock-reservations': (state.resourcesData['stock-reservations'] || []).map(function (r) { return { id: r.id, name: r.reference || r.id }; }),
      'pending-leave': (state.resourcesData.leave || []).filter(function (r) { return r.status === 'PENDING'; }).map(function (r) { return { id: r.id, name: r.leave_type + ' ' + r.starts_on }; }),
      'draft-payroll': (state.resourcesData.payroll || []).filter(function (r) { return r.status === 'DRAFT'; }).map(function (r) { return { id: r.id, name: r.period_start + ' → ' + r.period_end }; }),
      batches: (state.resourcesData['inventory-batches'] || []).map(function (r) { return { id: r.id, name: r.lot_code || r.id }; })
    };
  }

  function resourceRowsFor(state, name) {
    if (name === 'branches') return state.branches;
    if (name === 'warehouses') return state.warehouses;
    if (name === 'units') return state.units;
    if (name === 'categories') return state.categories;
    if (name === 'suppliers') return state.suppliers;
    if (name === 'customers') return state.customers;
    if (name === 'tables') return state.tables;
    if (name === 'accounts') return state.accounts;
    if (name === 'banks') return state.banks;
    if (name === 'employees') return state.employees;
    if (name === 'reservations') return state.reservations;
    if (name === 'restaurant-modifiers') return state.modifiers;
    if (name === 'balances') {
      return state.products.map(function (p) {
        return { id: p.id, product_id: p.id, warehouse_id: WH_MAIN, quantity: p.stock, reserved_quantity: 0, average_cost: p.cost };
      });
    }
    if (!state.resourcesData[name]) state.resourcesData[name] = [];
    return state.resourcesData[name];
  }

  function buildInvoiceReceipt(state, sale) {
    var branch = state.branches.find(function (b) { return b.id === sale.branchId; });
    var payments = Array.isArray(sale.payments) && sale.payments.length ? sale.payments : [{ method: 'CASH', amount: sale.total, reference: null }];
    return {
      id: sale.saleNumber,
      serverId: sale.id,
      date: sale.completedAt || new Date().toISOString(),
      company: state.appSettings.company || 'Nexus POS',
      customer: sale.customerName || 'عميل نقدي / Cash customer',
      branch: sale.branchName || (branch ? branch.name : 'الفرع الرئيسي'),
      channel: sale.channel || 'POS',
      status: sale.status || 'COMPLETED',
      payment: payments.map(function (row) { return row.method + ' ' + Number(row.amount || 0).toFixed(2); }).join(' + '),
      paymentRef: payments.map(function (row) { return row.reference; }).filter(Boolean).join(' / '),
      total: Number(sale.total || 0),
      subtotal: Number(sale.subtotal || 0),
      discount: Number(sale.discountTotal || 0),
      vat: Number(sale.taxTotal || 0),
      tip: Number(sale.tipTotal || 0),
      shipping: Number(sale.shippingTotal || 0),
      note: sale.notes || '',
      footer: state.appSettings.receiptFooter || 'شكرًا لزيارتكم',
      items: (sale.items || []).map(function (it) {
        return {
          name: it.name || 'صنف',
          sku: it.sku || 'ITEM',
          quantity: Number(it.quantity || 1),
          unit: it.unit || 'قطعة',
          unitPrice: Number(it.unitPrice || 0),
          discount: Number(it.discount || 0),
          taxRate: Number(it.taxRate ?? 14),
          total: Number(it.total || Number(it.quantity || 1) * Number(it.unitPrice || 0)),
          bundleComponents: [],
          deviceDetails: it.deviceDetails || null,
          deviceScan: it.deviceScan || null
        };
      })
    };
  }

  // EventSource adapter for /api/realtime/events
  var RealEventSource = window.EventSource;
  window.EventSource = function (url) {
    var path = String(url || '');
    if (path.indexOf('/api/realtime/events') !== -1) {
      var listeners = {};
      var es = {
        readyState: 1,
        url: path,
        onopen: null,
        onmessage: null,
        onerror: null,
        addEventListener: function (type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
        removeEventListener: function (type, fn) {
          if (!listeners[type]) return;
          listeners[type] = listeners[type].filter(function (f) { return f !== fn; });
        },
        close: function () { es.readyState = 2; }
      };
      setTimeout(function () { if (typeof es.onopen === 'function') es.onopen(new Event('open')); }, 20);
      return es;
    }
    return new RealEventSource(url);
  };

  var realFetch = window.fetch.bind(window);
  window.fetch = async function (input, init) {
    var rawUrl = typeof input === 'string' ? input : (input && input.url ? input.url : String(input));
    var parsed;
    try { parsed = new URL(rawUrl, window.location.origin); } catch (e) { return realFetch(input, init); }
    var pathname = parsed.pathname;
    if (pathname.indexOf(BASE + '/api/') === 0) {
      pathname = pathname.slice(BASE.length);
    }
    if (pathname.indexOf('/api/') !== 0) {
      return realFetch(input, init);
    }

    var method = ((init && init.method) || (typeof input !== 'string' && input && input.method) || 'GET').toUpperCase();
    var body = {};
    try {
      if (init && typeof init.body === 'string' && init.body) {
        body = JSON.parse(init.body);
      } else if (init && typeof FormData !== 'undefined' && init.body instanceof FormData) {
        init.body.forEach(function (val, key) { body[key] = typeof val === 'string' ? val : (val && val.name ? val.name : ''); });
      }
    } catch (e) {}

    var state = loadState();
    var activeShift = state.shifts.find(function (s) { return s.status === 'OPEN'; }) || null;

    if (pathname === '/api/health') {
      return jsonResponse({ status: 'ok', database: 'connected' });
    }

    if (pathname === '/api/license' || pathname === '/api/admin/license') {
      return jsonResponse({
        status: 'active', enforcement: 'off', deviceEnforcement: 'off',
        customerName: state.appSettings.company, edition: 'Enterprise',
        maxBranches: 99, maxUsers: 999, expiresAt: null, isLifetime: true
      });
    }

    if (pathname === '/api/device/status') {
      return jsonResponse({ approved: true, status: 'active', enforcement: 'off', deviceName: 'جهاز الكاشير الرئيسي' });
    }

    if (pathname === '/api/system/status') {
      if (method === 'POST') {
        state.maintenance = { enabled: Boolean(body.enabled), message: String(body.message || state.maintenance.message) };
        saveState(state);
      }
      return jsonResponse(state.maintenance);
    }

    if (pathname === '/api/auth/login' || pathname === '/api/auth/google' || pathname === '/api/auth/register') {
      state.loggedIn = true;
      if (body && body.username) state.actor.username = String(body.username).trim() || 'admin';
      saveState(state);
      return jsonResponse({ ok: true, user: state.actor, isSystemAdmin: true });
    }

    if (pathname === '/api/auth/logout') {
      state.loggedIn = false;
      saveState(state);
      return jsonResponse({ ok: true });
    }

    if (pathname === '/api/auth/password-reset/request' || pathname === '/api/auth/password-reset/confirm') {
      return jsonResponse({ ok: true, message: 'تم استلام طلب استعادة كلمة المرور.' });
    }

    // Public & Customer Portal APIs
    if (pathname === '/api/public/reviews') {
      return jsonResponse({ reviews: state.customerReviews.filter(function (r) { return r.status === 'APPROVED'; }) });
    }

    if (pathname === '/api/public/reservations') {
      if (method === 'POST') {
        var rToken = newUuid().replace(/-/g, '');
        var tbl = state.tables.find(function (t) { return !body.branchId || t.branchId === body.branchId; }) || state.tables[0];
        var newRes = {
          id: newUuid(), token: rToken, guest_name: String(body.guestName || 'ضيف'),
          guest_phone: String(body.guestPhone || ''), branch_id: body.branchId || BRANCH_MAIN,
          table_id: tbl ? tbl.id : TBL_2, party_size: Number(body.partySize || 2),
          reserved_at: body.startsAt || new Date(Date.now() + 7200000).toISOString(),
          ends_at: new Date(Date.now() + 14400000).toISOString(), status: 'PENDING'
        };
        state.reservations.unshift(newRes);
        saveState(state);
        return jsonResponse({ id: newRes.id, status: newRes.status, trackingToken: rToken, trackingLink: BASE + '/reservation/' + rToken }, 201);
      }
      return jsonResponse({ branches: state.branches });
    }

    if (pathname.indexOf('/api/public/reservations/') === 0) {
      var resTok = pathname.split('/')[4];
      var foundRes = state.reservations.find(function (r) { return r.token === resTok; }) || state.reservations[0];
      if (method === 'DELETE' && foundRes) {
        foundRes.status = 'CANCELLED';
        saveState(state);
        return jsonResponse({ ok: true, status: 'CANCELLED' });
      }
      var resBranch = state.branches.find(function (b) { return b.id === (foundRes && foundRes.branch_id); });
      return jsonResponse({
        kind: 'reservation',
        status: foundRes ? foundRes.status : 'CONFIRMED',
        guestName: foundRes ? foundRes.guest_name : 'عميل',
        partySize: foundRes ? foundRes.party_size : 2,
        reservedAt: foundRes ? foundRes.reserved_at : new Date().toISOString(),
        branchName: resBranch ? resBranch.name : state.branches[0].name
      });
    }

    if (pathname.indexOf('/api/public/orders/') === 0) {
      var ord0 = state.onlineOrders[0];
      return jsonResponse({
        kind: 'order',
        orderNumber: ord0 ? ord0.order_number : 'ONL-2081',
        status: ord0 ? ord0.status : 'CONFIRMED',
        total: ord0 ? ord0.total : 13527,
        customerName: ord0 ? ord0.customer_name : 'عميل',
        createdAt: ord0 ? ord0.created_at : new Date().toISOString(),
        items: ord0 ? ord0.items : []
      });
    }

    if (pathname === '/api/customer/auth') {
      if (method === 'GET') return jsonResponse({ messageDeliveryConfigured: true });
      if (body.action === 'request') {
        state.customerPhone = String(body.phone || '+201012345678');
        saveState(state);
        return jsonResponse({ accepted: true });
      }
      if (body.action === 'verify') {
        state.customerLoggedIn = true;
        saveState(state);
        return jsonResponse({ ok: true });
      }
      if (body.action === 'logout') {
        state.customerLoggedIn = false;
        saveState(state);
        return jsonResponse({ ok: true });
      }
      return jsonResponse({ ok: true });
    }

    if (pathname === '/api/customer/account') {
      if (!state.customerLoggedIn) return jsonResponse({ error: 'Authentication required.' }, 401);
      if (method === 'POST') {
        if (body.action === 'review') {
          var rev = { id: newUuid(), rating: Number(body.rating || 5), comment: String(body.comment || ''), status: 'PENDING', sale_number: 'INV-2026-0891', customer_name: 'أحمد محمود الشناوي', branch_name: state.branches[0].name, created_at: new Date().toISOString(), reviewed_at: null };
          state.customerReviews.unshift(rev);
          saveState(state);
          return jsonResponse({ id: rev.id, status: 'PENDING' }, 201);
        }
        return jsonResponse({ ok: true });
      }
      return jsonResponse({
        phone: state.customerPhone,
        orders: state.sales.map(function (s) { return { id: s.id, sale_number: s.saleNumber, completed_at: s.completedAt, total: s.total, status: s.status, branch_name: s.branchName, items: s.items }; }),
        points: [{ branch_name: state.branches[0].name, balance: 1250, lifetime_earned: 3400 }],
        coupons: [],
        giftCards: state.resourcesData['gift-cards'] || [],
        reservations: state.reservations,
        eligibleReviews: state.sales.slice(0, 1).map(function (s) { return { id: s.id, sale_number: s.saleNumber, completed_at: s.completedAt, total: s.total }; }),
        reviews: state.customerReviews
      });
    }

    if (pathname.indexOf('/api/customer/receipts/') === 0) {
      var cSaleId = pathname.split('/')[4];
      var cSale = state.sales.find(function (s) { return s.id === cSaleId; }) || state.sales[0];
      return jsonResponse(buildInvoiceReceipt(state, cSale));
    }

    if (pathname === '/api/customer/reviews') {
      if (method === 'PATCH') {
        var targetRev = state.customerReviews.find(function (r) { return r.id === body.id; });
        if (targetRev && body.status) {
          targetRev.status = body.status;
          targetRev.reviewed_at = new Date().toISOString();
          saveState(state);
        }
        return jsonResponse({ id: body.id, status: body.status });
      }
      var stFilter = parsed.searchParams.get('status') || 'PENDING';
      var revRows = stFilter === 'ALL' ? state.customerReviews : state.customerReviews.filter(function (r) { return r.status === stFilter; });
      return jsonResponse({ rows: revRows });
    }

    if (!state.loggedIn && pathname !== '/api/assistant') {
      return jsonResponse({ error: 'Authentication required.' }, 401);
    }

    // Core Authenticated Routes
    if (pathname === '/api/me') return jsonResponse({ actor: state.actor });

    if (pathname === '/api/preferences') {
      if (method === 'PATCH' || method === 'POST') {
        state.preferences = Object.assign({}, state.preferences, body || {});
        saveState(state);
      }
      return jsonResponse(state.preferences || { theme: 'dark' });
    }

    if (pathname === '/api/account/avatar') {
      if (method === 'POST' || method === 'DELETE') return jsonResponse({ ok: true });
      return new Response(null, { status: 204 });
    }

    if (pathname === '/api/account') {
      if (method === 'PATCH') {
        if (body.displayName) state.actor.displayName = String(body.displayName).trim();
        if (body.email) state.actor.email = String(body.email).trim().toLowerCase();
        saveState(state);
        return jsonResponse({ ok: true, account: { username: state.actor.username, displayName: state.actor.displayName, email: state.actor.email } });
      }
      return jsonResponse({
        username: state.actor.username,
        displayName: state.actor.displayName,
        email: state.actor.email,
        roleTitle: 'مدير النظام (System Administrator)',
        roleCode: 'SYSTEM_ADMIN',
        branchName: 'كل الفروع',
        isSystemAdmin: true,
        permissions: state.actor.permissions,
        deviceSubscription: {
          deviceFingerprint: 'DEV-MAIN-TERMINAL-01',
          deviceName: 'جهاز الكاشير الرئيسي',
          browser: 'Web Browser',
          os: 'Desktop',
          ipAddress: '192.168.1.10',
          status: 'active',
          durationDays: 365,
          activatedAt: new Date().toISOString(),
          expiresAt: null,
          isLifetime: true,
          daysRemaining: null
        },
        systemLicense: { status: 'active', enforcement: 'off', expiresAt: null, isLifetime: true }
      });
    }

    if (pathname === '/api/bootstrap') {
      var reqBranch = parsed.searchParams.get('branchId') || BRANCH_MAIN;
      return jsonResponse({
        actor: state.actor,
        catalogLoaded: true,
        selectedBranchId: reqBranch,
        customers: state.customers.map(function (c) { return { id: c.id, name: c.name }; }),
        coupons: [],
        appSettings: state.appSettings,
        preferences: state.preferences,
        branches: state.branches,
        warehouses: state.warehouses,
        units: state.units,
        products: state.products.filter(function (p) { return !p.archivedAt; }),
        openShift: activeShift,
        anyOpenShift: activeShift,
        tables: state.tables
      });
    }

    if (pathname === '/api/dashboard') {
      var todayTotal = state.dailySales[state.dailySales.length - 1].total;
      var weekTotal = state.dailySales.reduce(function (acc, d) { return acc + Number(d.total || 0); }, 0);
      var retTotal = state.returns.filter(function (r) { return r.status === 'COMPLETED'; }).reduce(function (acc, r) { return acc + Number(r.total || 0); }, 0);
      var invValue = state.products.reduce(function (acc, p) { return acc + Number(p.stock || 0) * Number(p.cost || 0); }, 0);
      var lowRows = state.products.filter(function (p) { return !p.archivedAt && p.stock <= p.minStock; }).map(function (p) {
        return { id: p.id, sku: p.sku, name: p.name, minStock: p.minStock, available: p.stock };
      });
      return jsonResponse({
        sales: {
          total: weekTotal + 184500,
          today: todayTotal,
          grossTotal: weekTotal + 184500,
          netTotal: weekTotal + 184500 - retTotal,
          netToday: todayTotal,
          returnsTotal: retTotal,
          returnsToday: 0
        },
        inventory: { value: invValue },
        daily: state.dailySales,
        branches: [
          { id: BRANCH_MAIN, name: state.branches[0].name, total: 248900, invoices: 42 + state.sales.length, today: Math.round(todayTotal * 0.72) },
          { id: BRANCH_ZAMALEK, name: state.branches[1].name, total: 84250, invoices: 19, today: Math.round(todayTotal * 0.28) }
        ],
        lowStock: lowRows,
        lowStockCount: lowRows.length,
        canViewInventory: true
      });
    }

    if (pathname === '/api/notifications') {
      if (method === 'POST' || method === 'PATCH') {
        state.notifications.forEach(function (n) { n.readAt = new Date().toISOString(); });
        saveState(state);
        return jsonResponse({ ok: true });
      }
      return jsonResponse({
        notifications: state.notifications,
        unreadCount: state.notifications.filter(function (n) { return !n.readAt; }).length
      });
    }

    // Shifts & Closure Reports
    if (pathname === '/api/shifts/active') {
      var openShifts = state.shifts.filter(function (s) { return s.status === 'OPEN'; }).map(function (s) {
        return { id: s.id, userId: s.userId, cashierName: s.cashierName, branchId: s.branchId, branchName: s.branchName, registerName: s.registerName, openedAt: s.openedAt };
      });
      return jsonResponse({ shifts: openShifts });
    }

    if (pathname.indexOf('/api/shifts/') === 0 && pathname.endsWith('/report')) {
      var repShiftId = pathname.split('/')[3];
      var repShift = state.shifts.find(function (s) { return s.id === repShiftId; });
      if (!repShift || !repShift.report) return jsonResponse({ error: 'لا يوجد تقرير إقفال محفوظ لهذه الوردية.' }, 404);
      return jsonResponse(repShift.report);
    }

    if (pathname === '/api/shifts') {
      if (method === 'POST') {
        if (body.action === 'open') {
          var reg = state.registers.find(function (r) { return r.id === body.cashRegisterId; }) || state.registers[0];
          var br = state.branches.find(function (b) { return b.id === (body.branchId || reg.branchId); }) || state.branches[0];
          var opened = {
            id: newUuid(), cashRegisterId: reg.id, status: 'OPEN', userId: state.actor.id,
            cashierName: state.actor.displayName, branchId: br.id, branchName: br.name, registerName: reg.name,
            openedAt: new Date().toISOString(), closedAt: null,
            openingCash: Number(body.openingCash || 0), expectedCash: Number(body.openingCash || 0),
            actualCash: null, variance: null, hasReport: false, movements: [], report: null
          };
          state.shifts.unshift(opened);
          saveState(state);
          return jsonResponse(opened, 201);
        }
        var targetShift = state.shifts.find(function (s) { return s.id === body.shiftId; }) || activeShift;
        if (!targetShift) return jsonResponse({ error: 'الوردية غير موجودة.' }, 400);
        if (body.action === 'cash') {
          var amt = Number(body.amount || 0);
          var signed = body.movementType === 'WITHDRAWAL' ? -amt : amt;
          targetShift.expectedCash = Number((Number(targetShift.expectedCash || 0) + signed).toFixed(2));
          targetShift.movements = targetShift.movements || [];
          targetShift.movements.push({ type: body.movementType || 'DEPOSIT', source: 'cash', count: 1, amount: signed });
          saveState(state);
          return jsonResponse({ id: newUuid(), expectedCash: targetShift.expectedCash }, 201);
        }
        if (body.action === 'close') {
          var actual = Number(body.actualCash ?? targetShift.expectedCash);
          var variance = Number((actual - Number(targetShift.expectedCash || 0)).toFixed(2));
          targetShift.status = 'CLOSED';
          targetShift.closedAt = new Date().toISOString();
          targetShift.actualCash = actual;
          targetShift.variance = variance;
          targetShift.hasReport = true;
          targetShift.report = {
            version: 1, id: targetShift.id, company: state.appSettings.company,
            branchName: targetShift.branchName, registerName: targetShift.registerName,
            cashierName: targetShift.cashierName, closedByName: state.actor.displayName,
            openedAt: targetShift.openedAt, closedAt: targetShift.closedAt,
            openingCash: targetShift.openingCash, expectedCash: targetShift.expectedCash,
            actualCash: actual, variance: variance, notes: String(body.notes || ''),
            sales: { count: state.sales.length, subtotal: 27412, discount: 0, tax: 3838, tips: 0, total: 31250 },
            payments: [{ method: 'CARD', count: 1, amount: 13452 }, { method: 'CASH', count: 1, amount: 17798 }],
            movements: targetShift.movements || []
          };
          saveState(state);
          return jsonResponse({ id: targetShift.id, reportId: targetShift.id, status: 'CLOSED', variance: variance });
        }
      }
      return jsonResponse({ shifts: state.shifts, registers: state.registers, branches: state.branches });
    }

    // Sales, Checkout, Invoice Preview (/api/sales/[id]) & Sales Import
    if (pathname.indexOf('/api/sales/') === 0 && pathname !== '/api/sales/import') {
      var reqSaleId = pathname.split('/')[3];
      var foundSale = state.sales.find(function (s) { return s.id === reqSaleId || s.saleNumber === reqSaleId; });
      if (!foundSale) return jsonResponse({ error: 'Invoice not found.' }, 404);
      return jsonResponse(buildInvoiceReceipt(state, foundSale));
    }

    if (pathname === '/api/sales/import') {
      var rowsCount = Array.isArray(body.rows) ? body.rows.length : (Array.isArray(body.sales) ? body.sales.length : 1);
      return jsonResponse({ ok: true, imported: rowsCount, results: [] }, 201);
    }

    if (pathname === '/api/sales' || pathname === '/api/checkout') {
      if (method === 'POST') {
        var salePayload = body.sale || body;
        var reqItems = Array.isArray(salePayload.items) ? salePayload.items : [];
        var subtotal = 0, discountTotal = 0, taxTotal = 0;
        var builtItems = reqItems.map(function (it) {
          var prod = state.products.find(function (p) { return p.id === it.productId; });
          var qty = Number(it.quantity || 1);
          var unitPrice = prod ? Number(prod.price || 0) : 100;
          var rate = prod ? Number(prod.taxRate ?? 14) : 14;
          var disc = Number(it.discount || 0);
          var net = Math.max(0, unitPrice * qty - disc);
          var tax = Number((net * rate / 100).toFixed(2));
          subtotal += unitPrice * qty;
          discountTotal += disc;
          taxTotal += tax;
          if (prod) prod.stock = Math.max(0, Number(prod.stock || 0) - qty);
          return {
            saleItemId: newUuid(),
            productId: prod ? prod.id : it.productId,
            name: prod ? prod.name : 'صنف مبيعات',
            sku: prod ? prod.sku : 'ITEM',
            unit: prod ? (prod.salesUnitName || 'قطعة') : 'قطعة',
            unitId: it.unitId || UNIT_PCS,
            quantity: qty,
            unitPrice: unitPrice,
            discount: disc,
            taxRate: rate,
            total: Number((net + tax).toFixed(2)),
            deviceScan: it.deviceScan || null
          };
        });
        var tipVal = Number(salePayload.tipTotal || 0);
        var shipVal = Number(salePayload.shippingTotal || 0);
        var total = Number((subtotal - discountTotal + taxTotal + tipVal + shipVal).toFixed(2));
        var saleNum = 'INV-2026-0' + (state.saleCounter++);
        var brObj = state.branches.find(function (b) { return b.id === salePayload.branchId; }) || state.branches[0];
        var custObj = state.customers.find(function (c) { return c.id === salePayload.customerId; });
        var paymentsArr = Array.isArray(salePayload.payments) && salePayload.payments.length ? salePayload.payments : [{ method: 'CASH', amount: total }];
        var createdSale = {
          id: newUuid(),
          saleNumber: saleNum,
          branchId: brObj.id,
          branchName: brObj.name,
          warehouseId: salePayload.warehouseId || WH_MAIN,
          customerId: custObj ? custObj.id : null,
          customerName: custObj ? custObj.name : 'عميل نقدي / Cash customer',
          channel: salePayload.channel || 'POS',
          subtotal: Number(subtotal.toFixed(2)),
          discountTotal: Number(discountTotal.toFixed(2)),
          taxTotal: Number(taxTotal.toFixed(2)),
          tipTotal: tipVal,
          shippingTotal: shipVal,
          total: total,
          status: 'COMPLETED',
          notes: String(salePayload.notes || ''),
          completedAt: new Date().toISOString(),
          payments: paymentsArr,
          items: builtItems
        };
        state.sales.unshift(createdSale);
        state.dailySales[state.dailySales.length - 1].total = Number((state.dailySales[state.dailySales.length - 1].total + total).toFixed(2));
        var cashPaid = paymentsArr.filter(function (p) { return p.method === 'CASH'; }).reduce(function (s, p) { return s + Number(p.amount || 0); }, 0);
        if (activeShift && cashPaid > 0) {
          activeShift.expectedCash = Number((Number(activeShift.expectedCash || 0) + cashPaid).toFixed(2));
        }
        if (pathname === '/api/checkout' && body.wallet) {
          var wt = {
            id: newUuid(), provider: body.wallet.provider || 'INSTAPAY', merchant_phone: '01000000000',
            sender_phone: body.wallet.senderPhone || '', amount: Number(body.wallet.amount || total),
            reference_number: body.wallet.referenceNumber || ('WAL-' + Date.now()),
            status: body.wallet.confirmed ? 'CONFIRMED' : 'PENDING',
            pos_sale_number: saleNum, verified_at: body.wallet.confirmed ? new Date().toISOString() : null,
            verified_by_name: body.wallet.confirmed ? state.actor.displayName : null,
            created_at: new Date().toISOString()
          };
          state.walletTransfers.unshift(wt);
          saveState(state);
          return jsonResponse({ sale: { id: createdSale.id, saleNumber: createdSale.saleNumber, total: createdSale.total }, wallet: wt }, 201);
        }
        saveState(state);
        return jsonResponse({ id: createdSale.id, saleNumber: createdSale.saleNumber, total: createdSale.total }, 201);
      }
      return jsonResponse({ sales: state.sales });
    }

    // Returns (GET search/list, POST create/draft, PATCH approve/void)
    if (pathname === '/api/returns') {
      if (method === 'GET') {
        var rq = (parsed.searchParams.get('q') || '').trim();
        var rmode = (parsed.searchParams.get('mode') || '').trim();
        if (rq && rmode !== 'list') {
          var matchedSales = state.sales.filter(function (s) {
            return s.saleNumber.toUpperCase() === rq.toUpperCase() || s.saleNumber.toUpperCase().indexOf(rq.toUpperCase()) !== -1;
          }).slice(0, 1).map(function (s) {
            return {
              id: s.id, saleNumber: s.saleNumber, branchId: s.branchId, warehouseId: s.warehouseId,
              channel: s.channel, total: s.total, completedAt: s.completedAt, branch: s.branchName,
              items: (s.items || []).map(function (it) {
                return {
                  saleItemId: it.saleItemId || newUuid(), name: it.name, code: it.sku,
                  bundleSnapshot: false, identifiedDevice: false, bundleComponents: [],
                  quantity: it.quantity, unitPrice: it.unitPrice, lineTotal: it.total,
                  unitId: it.unitId || UNIT_PCS, returnedQuantity: 0
                };
              })
            };
          });
          return jsonResponse({ sales: matchedSales });
        }
        return jsonResponse({ returns: state.returns });
      }
      if (method === 'POST') {
        var rSale = state.sales.find(function (s) { return s.id === body.saleId; }) || state.sales[0];
        var retNum = 'RET-2026-0' + (state.returnCounter++);
        var rStatus = body.mode === 'draft' ? 'DRAFT' : 'COMPLETED';
        var rItems = (body.items || []).map(function (it) {
          var si = rSale ? (rSale.items || []).find(function (x) { return x.saleItemId === it.saleItemId; }) : null;
          var qty = Number(it.quantity || 1);
          var amt = si ? Number((si.total / Math.max(1, si.quantity) * qty).toFixed(2)) : 100;
          if (rStatus === 'COMPLETED' && si && it.condition !== 'DAMAGED') {
            var pr = state.products.find(function (p) { return p.id === si.productId; });
            if (pr) pr.stock = Number(pr.stock || 0) + qty;
          }
          return { id: newUuid(), productName: si ? si.name : 'صنف مرتجع', code: si ? si.sku : 'ITEM', quantity: qty, amount: amt, condition: it.condition || 'RESELLABLE' };
        });
        var rTotal = rItems.reduce(function (s, i) { return s + Number(i.amount || 0); }, 0);
        var rec = {
          id: newUuid(), returnNumber: retNum, saleId: rSale ? rSale.id : newUuid(),
          saleNumber: rSale ? rSale.saleNumber : 'INV-2026-0891', branchId: BRANCH_MAIN,
          branch: state.branches[0].name, warehouseId: WH_MAIN, warehouse: state.warehouses[0].name,
          status: rStatus, total: rTotal, refundMethod: body.refundMethod || 'CASH',
          creditTotal: 0, refundTotal: rTotal, notes: String(body.notes || ''),
          createdAt: new Date().toISOString(), cashier: state.actor.displayName, items: rItems
        };
        state.returns.unshift(rec);
        saveState(state);
        return jsonResponse({ id: rec.id, returnNumber: rec.returnNumber, status: rec.status, refundTotal: rTotal }, 201);
      }
      if (method === 'PATCH') {
        var foundRet = state.returns.find(function (r) { return r.id === body.returnId; });
        if (foundRet) {
          foundRet.status = body.action === 'approve' ? 'COMPLETED' : 'VOID';
          saveState(state);
          return jsonResponse({ returnNumber: foundRet.returnNumber, status: foundRet.status });
        }
        return jsonResponse({ error: 'المرتجع غير موجود.' }, 404);
      }
    }

    // Restaurant Orders, Settlement, Status, Modifiers, Stages & Table Release
    if (pathname === '/api/restaurant/stages') {
      return jsonResponse({
        stages: [
          { id: 'NEW', status: 'NEW', next: ['CONFIRMED', 'CANCELLED'] },
          { id: 'CONFIRMED', status: 'CONFIRMED', next: ['PREPARING', 'CANCELLED'] },
          { id: 'PREPARING', status: 'PREPARING', next: ['READY', 'CANCELLED'] },
          { id: 'READY', status: 'READY', next: ['SERVED', 'OUT_FOR_DELIVERY', 'COMPLETED'] },
          { id: 'SERVED', status: 'SERVED', next: ['COMPLETED'] },
          { id: 'OUT_FOR_DELIVERY', status: 'OUT_FOR_DELIVERY', next: ['COMPLETED', 'CANCELLED'] },
          { id: 'COMPLETED', status: 'COMPLETED', next: [] },
          { id: 'CANCELLED', status: 'CANCELLED', next: [] }
        ]
      });
    }

    if (pathname === '/api/restaurant/modifiers') {
      var modProdId = parsed.searchParams.get('productId');
      var mods = state.modifiers.filter(function (m) { return m.active && (!modProdId || m.product_id === modProdId); });
      return jsonResponse({ modifiers: mods.map(function (m) { return { id: m.id, name: m.name, priceDelta: Number(m.priceDelta ?? m.price_delta ?? 0) }; }) });
    }

    if (pathname.indexOf('/api/restaurant/tables/') === 0 && pathname.endsWith('/status')) {
      var tblId = pathname.split('/')[4];
      var tblObj = state.tables.find(function (t) { return t.id === tblId; });
      if (!tblObj) return jsonResponse({ error: 'الطاولة غير موجودة.' }, 404);
      var openTblOrders = state.restaurantOrders.filter(function (o) { return o.tableId === tblId && !['COMPLETED', 'CANCELLED'].includes(o.status); });
      if (openTblOrders.length > 0 && body.status === 'AVAILABLE') {
        return jsonResponse({ error: 'أكمل أو ألغِ طلبات الطاولة أولاً قبل تحريرها.' }, 400);
      }
      tblObj.status = body.status || 'AVAILABLE';
      saveState(state);
      return jsonResponse({ id: tblObj.id, status: tblObj.status });
    }

    if (pathname.indexOf('/api/restaurant/orders/') === 0 && pathname.endsWith('/settle')) {
      var settleOid = pathname.split('/')[4];
      var sOrder = state.restaurantOrders.find(function (o) { return o.id === settleOid; });
      if (!sOrder) return jsonResponse({ error: 'الطلب غير موجود.' }, 404);
      if (sOrder.saleId) {
        var existingSale = state.sales.find(function (s) { return s.id === sOrder.saleId; });
        return jsonResponse({ id: sOrder.saleId, saleNumber: sOrder.saleNumber, total: existingSale ? existingSale.total : sOrder.total }, 201);
      }
      if (sOrder.status !== 'COMPLETED') {
        return jsonResponse({ error: 'أكمل الطلب أولاً قبل التحصيل وإصدار الفاتورة.' }, 400);
      }
      var sTip = Number(body.tipTotal || 0);
      var sTotal = Number((Number(sOrder.total || 0) + sTip).toFixed(2));
      var sSubtotal = Number((Number(sOrder.total || 0) / 1.14).toFixed(2));
      var sVat = Number((Number(sOrder.total || 0) - sSubtotal).toFixed(2));
      var sSaleId = newUuid();
      var sSaleNum = 'INV-2026-0' + (state.saleCounter++);
      var sBranch = state.branches.find(function (b) { return b.id === sOrder.branchId; }) || state.branches[0];
      var sCust = state.customers.find(function (c) { return c.id === (sOrder.customerId || body.customerId); });
      var sPayments = Array.isArray(body.payments) && body.payments.length ? body.payments : [{ method: 'CASH', amount: sTotal }];
      var sSale = {
        id: sSaleId,
        saleNumber: sSaleNum,
        branchId: sBranch.id,
        branchName: sBranch.name,
        warehouseId: WH_MAIN,
        customerId: sCust ? sCust.id : null,
        customerName: sCust ? sCust.name : 'عميل نقدي / Cash customer',
        channel: 'POS',
        subtotal: sSubtotal,
        discountTotal: 0,
        taxTotal: sVat,
        tipTotal: sTip,
        shippingTotal: 0,
        total: sTotal,
        status: 'COMPLETED',
        notes: sOrder.orderNumber,
        completedAt: new Date().toISOString(),
        payments: sPayments,
        items: (sOrder.items || []).map(function (it) {
          var qty = Number(it.quantity || 1);
          var up = Number(it.unitPrice || Math.round(sOrder.total / Math.max(1, (sOrder.items || []).length)));
          return {
            saleItemId: newUuid(),
            productId: it.productId || PROD_6,
            name: it.name,
            sku: it.sku || 'REST',
            unit: 'قطعة',
            unitId: UNIT_PCS,
            quantity: qty,
            unitPrice: up,
            discount: 0,
            taxRate: 14,
            total: Number((up * qty).toFixed(2))
          };
        })
      };
      sOrder.saleId = sSaleId;
      sOrder.saleNumber = sSaleNum;
      state.sales.unshift(sSale);
      state.dailySales[state.dailySales.length - 1].total = Number((state.dailySales[state.dailySales.length - 1].total + sTotal).toFixed(2));
      if (sOrder.tableId) {
        var otherOpen = state.restaurantOrders.some(function (o) { return o.tableId === sOrder.tableId && o.id !== sOrder.id && !['COMPLETED', 'CANCELLED'].includes(o.status); });
        var linkedTbl = state.tables.find(function (t) { return t.id === sOrder.tableId; });
        if (linkedTbl && !otherOpen) linkedTbl.status = 'AVAILABLE';
      }
      saveState(state);
      return jsonResponse({ id: sSaleId, saleNumber: sSaleNum, total: sTotal }, 201);
    }

    if (pathname.indexOf('/api/restaurant/orders/') === 0 && pathname.endsWith('/status')) {
      var stOid = pathname.split('/')[4];
      var stOrder = state.restaurantOrders.find(function (o) { return o.id === stOid; });
      if (!stOrder) return jsonResponse({ error: 'الطلب غير موجود.' }, 404);
      var prevStatus = stOrder.status;
      stOrder.status = body.status || 'COMPLETED';
      if (stOrder.status === 'COMPLETED' && prevStatus !== 'COMPLETED') {
        (stOrder.items || []).forEach(function (it) {
          var pr = state.products.find(function (p) { return p.id === it.productId || p.name === it.name; });
          if (pr) pr.stock = Math.max(0, Number(pr.stock || 0) - Number(it.quantity || 1));
        });
      }
      if (['COMPLETED', 'CANCELLED'].includes(stOrder.status) && stOrder.tableId) {
        var stillOpen = state.restaurantOrders.some(function (o) { return o.tableId === stOrder.tableId && o.id !== stOrder.id && !['COMPLETED', 'CANCELLED'].includes(o.status); });
        var orderTbl = state.tables.find(function (t) { return t.id === stOrder.tableId; });
        if (orderTbl && !stillOpen && stOrder.status === 'CANCELLED') orderTbl.status = 'AVAILABLE';
      }
      saveState(state);
      return jsonResponse({ id: stOrder.id, status: stOrder.status });
    }

    if (pathname === '/api/restaurant/orders') {
      if (method === 'POST') {
        var rItems = (body.items || []).map(function (it) {
          var pr = state.products.find(function (p) { return p.id === it.productId; });
          var modObjs = (it.modifierIds || []).map(function (mid) {
            var m = state.modifiers.find(function (row) { return row.id === mid; });
            return m ? { name: m.name, priceDelta: Number(m.priceDelta ?? m.price_delta ?? 0) } : null;
          }).filter(Boolean);
          var modsAdd = modObjs.reduce(function (s, m) { return s + m.priceDelta; }, 0);
          var unitP = (pr ? Number(pr.price || 0) : 150) + modsAdd;
          return {
            productId: pr ? pr.id : it.productId,
            sku: pr ? pr.sku : 'REST',
            name: pr ? pr.name : 'صنف مطعم',
            quantity: Number(it.quantity || 1),
            unitPrice: unitP,
            modifiers: modObjs.map(function (m) { return { name: m.name }; })
          };
        });
        var ordTotal = rItems.reduce(function (s, i) { return s + i.unitPrice * i.quantity; }, 0);
        var selTbl = body.tableId ? state.tables.find(function (t) { return t.id === body.tableId; }) : null;
        if (selTbl) selTbl.status = 'OCCUPIED';
        var newROrder = {
          id: newUuid(),
          branchId: body.branchId || BRANCH_MAIN,
          orderNumber: 'RST-' + (state.orderCounter++),
          orderType: body.orderType || 'TAKEAWAY',
          status: 'NEW',
          total: Number(ordTotal.toFixed(2)),
          tableId: selTbl ? selTbl.id : null,
          tableName: selTbl ? selTbl.name : null,
          customerId: body.customerId || null,
          saleId: null,
          saleNumber: null,
          createdAt: new Date().toISOString(),
          items: rItems
        };
        state.restaurantOrders.unshift(newROrder);
        saveState(state);
        return jsonResponse({ id: newROrder.id, orderNumber: newROrder.orderNumber }, 201);
      }
      var filterTableId = parsed.searchParams.get('tableId');
      var listOrders = filterTableId
        ? state.restaurantOrders.filter(function (o) { return o.tableId === filterTableId; })
        : state.restaurantOrders;
      return jsonResponse({ orders: listOrders });
    }

    // Products, Lifecycle, Image, Import & Labels
    if (pathname.indexOf('/api/products/') === 0 && pathname.endsWith('/lifecycle')) {
      var lcId = pathname.split('/')[3];
      var lcProd = state.products.find(function (p) { return p.id === lcId; });
      if (!lcProd) return jsonResponse({ error: 'المنتج غير موجود.' }, 404);
      if (method === 'GET') {
        var used = state.sales.some(function (s) { return (s.items || []).some(function (i) { return i.productId === lcId; }); }) || lcProd.stock > 0;
        return jsonResponse({
          product: { id: lcProd.id, name: lcProd.name, sku: lcProd.sku, archivedAt: lcProd.archivedAt || null },
          reasons: used ? ['stock'] : [],
          outcome: used ? 'ARCHIVED' : 'DELETED'
        });
      }
      if (body.action === 'restore') {
        lcProd.archivedAt = null;
        saveState(state);
        return jsonResponse({ outcome: 'RESTORED', product: lcProd });
      }
      if (body.expectedOutcome === 'DELETED') {
        state.products = state.products.filter(function (p) { return p.id !== lcId; });
      } else {
        lcProd.archivedAt = new Date().toISOString();
      }
      saveState(state);
      return jsonResponse({ outcome: body.expectedOutcome || 'ARCHIVED', product: lcProd });
    }

    if (pathname.indexOf('/api/products/') === 0 && pathname.endsWith('/image')) {
      if (method === 'POST' || method === 'DELETE') return jsonResponse({ ok: true });
      return new Response(null, { status: 404 });
    }

    if (pathname === '/api/products/import') {
      var pRows = Array.isArray(body.rows) ? body.rows : (Array.isArray(body.products) ? body.products : []);
      return jsonResponse({ ok: true, imported: pRows.length, errors: [] }, 201);
    }

    if (pathname === '/api/products') {
      if (method === 'POST' || method === 'PATCH') {
        var pId = body.id || newUuid();
        var catObj = state.categories.find(function (c) { return c.id === body.categoryId; });
        var updatedProd = {
          id: pId,
          sku: String(body.sku || ('PRD-' + String(Date.now()).slice(-4))),
          name: String(body.name || 'صنف جديد'),
          categoryId: body.categoryId || CAT_ACC,
          categoryName: catObj ? catObj.name : 'المنتجات',
          inventoryUnitId: body.inventoryUnitId || UNIT_PCS,
          salesUnitId: body.salesUnitId || UNIT_PCS,
          purchaseUnitId: body.purchaseUnitId || UNIT_PCS,
          salesUnitCode: 'pcs',
          salesUnitName: 'قطعة',
          price: Number(body.price || 100),
          cost: Number(body.cost || 60),
          taxRate: Number(body.taxRate ?? 14),
          hasPrice: true,
          stock: Number(body.stock ?? 10),
          minStock: Number(body.minStock ?? 2),
          reorderLevel: Number(body.reorderLevel ?? 5),
          trackInventory: body.trackInventory !== false,
          trackBatches: Boolean(body.trackBatches),
          bundleEnabled: false,
          bundleComponents: [],
          barcodes: body.barcode ? [String(body.barcode)] : [],
          barcode: body.barcode ? String(body.barcode) : '',
          archivedAt: null,
          deviceDetails: body.deviceDetails || {}
        };
        var pIdx = state.products.findIndex(function (p) { return p.id === pId; });
        if (pIdx >= 0) state.products[pIdx] = Object.assign({}, state.products[pIdx], updatedProd);
        else state.products.unshift(updatedProd);
        saveState(state);
        return jsonResponse(updatedProd, method === 'POST' ? 201 : 200);
      }
      return jsonResponse({
        products: state.products,
        units: state.units,
        categories: state.categories,
        suppliers: state.suppliers,
        conversions: []
      });
    }

    if (pathname === '/api/labels') {
      var lblProd = state.products.find(function (p) { return p.id === body.productId; }) || state.products[0];
      var lblBatch = { id: newUuid(), branch_id: body.branchId || BRANCH_MAIN, product_id: lblProd.id, label_count: Number(body.count || 1), format: body.format || 'CODE128', created_at: new Date().toISOString() };
      resourceRowsFor(state, 'label-batches').unshift(lblBatch);
      saveState(state);
      return jsonResponse({ id: lblBatch.id, product: { id: lblProd.id, sku: lblProd.sku, name: lblProd.name, code: lblProd.barcode || lblProd.sku, price: lblProd.price }, count: lblBatch.label_count, format: lblBatch.format }, 201);
    }

    // Inventory Workspace, Balances, Movements
    if (pathname === '/api/inventory/balances') {
      var lowOnly = parsed.searchParams.get('low') === 'true';
      var bals = state.products.filter(function (p) { return !p.archivedAt && (!lowOnly || p.stock <= p.minStock); }).map(function (p) {
        return { id: p.id, sku: p.sku, name: p.name, minStock: p.minStock, reorderLevel: p.reorderLevel, available: p.stock };
      });
      return jsonResponse({ balances: bals });
    }

    if (pathname === '/api/inventory/movements') {
      if (method === 'POST') {
        var mvProd = state.products.find(function (p) { return p.id === body.productId; });
        var qNum = Number(body.quantity || 0);
        if (mvProd) {
          var isOut = body.movementType === 'ISSUE' || body.movementType === 'WASTE' || (body.movementType === 'ADJUSTMENT' && body.direction === 'OUT');
          mvProd.stock = Math.max(0, Number(mvProd.stock || 0) + (isOut ? -qNum : qNum));
        }
        var mv = { id: newUuid(), createdAt: new Date().toISOString(), productId: body.productId, productName: mvProd ? mvProd.name : 'صنف', warehouseId: body.warehouseId || WH_MAIN, warehouseName: state.warehouses[0].name, movementType: body.movementType || 'ADJUSTMENT', baseQuantity: qNum, notes: String(body.notes || '') };
        state.inventoryMovements.unshift(mv);
        saveState(state);
        return jsonResponse(mv, 201);
      }
      return jsonResponse({ movements: state.inventoryMovements });
    }

    if (pathname === '/api/inventory/workspace') {
      if (method === 'POST') {
        var wProd = state.products.find(function (p) { return p.id === body.productId; });
        if (wProd) {
          if (body.action === 'THRESHOLDS') {
            wProd.minStock = Number(body.minStock || 0);
            wProd.reorderLevel = Number(body.reorderLevel || 0);
          } else if (body.action === 'COUNT') {
            wProd.stock = Math.max(0, Number(body.quantity || 0));
          } else if (body.action === 'RECEIPT' || (body.action === 'ADJUSTMENT' && body.direction === 'IN')) {
            wProd.stock = Number(wProd.stock || 0) + Number(body.quantity || 0);
          } else if (['ISSUE', 'WASTE', 'ADJUSTMENT'].includes(body.action)) {
            wProd.stock = Math.max(0, Number(wProd.stock || 0) - Number(body.quantity || 0));
          }
          state.inventoryMovements.unshift({ id: newUuid(), createdAt: new Date().toISOString(), productId: wProd.id, productName: wProd.name, warehouseId: body.warehouseId || WH_MAIN, warehouseName: state.warehouses[0].name, movementType: body.action || 'ADJUSTMENT', baseQuantity: Number(body.quantity || 0), notes: String(body.notes || '') });
          saveState(state);
        }
        return jsonResponse({ ok: true }, 201);
      }
      var invVal = state.products.reduce(function (s, p) { return s + p.stock * p.cost; }, 0);
      var lowCnt = state.products.filter(function (p) { return !p.archivedAt && p.stock <= p.minStock; }).length;
      return jsonResponse({
        warehouseId: parsed.searchParams.get('warehouseId') || WH_MAIN,
        warehouses: state.warehouses,
        summary: { value: invVal, low: lowCnt },
        balances: state.products.filter(function (p) { return !p.archivedAt; }).map(function (p) {
          return {
            id: p.id, sku: p.sku, name: p.name, quantity: p.stock, reserved_quantity: 0,
            available: p.stock, unit_name: 'قطعة', min_stock: p.minStock, reorder_level: p.reorderLevel,
            average_cost: p.cost, track_batches: Boolean(p.trackBatches), identified: false
          };
        }),
        batches: [],
        movements: state.inventoryMovements,
        total: state.products.length,
        page: 1,
        pageSize: 50
      });
    }

    // Stock Transfers
    if (pathname.indexOf('/api/transfers/') === 0 && pathname.endsWith('/status')) {
      var trId = pathname.split('/')[3];
      var trObj = state.transfers.find(function (t) { return t.id === trId; });
      if (trObj && body.status) {
        trObj.status = body.status;
        if (body.status === 'IN_TRANSIT') trObj.items.forEach(function (i) { i.dispatchedQuantity = i.quantity; });
        if (body.status === 'RECEIVED') trObj.items.forEach(function (i) { i.receivedQuantity = i.quantity; });
        saveState(state);
      }
      return jsonResponse({ id: trId, status: body.status });
    }

    if (pathname === '/api/transfers') {
      if (method === 'POST') {
        var srcW = state.warehouses.find(function (w) { return w.id === body.sourceWarehouseId; }) || state.warehouses[0];
        var dstW = state.warehouses.find(function (w) { return w.id === body.destinationWarehouseId; }) || state.warehouses[1];
        var newTr = {
          id: newUuid(), transferNumber: 'TR-' + (state.transferCounter++), transfer_number: 'TR-' + state.transferCounter,
          status: 'DRAFT', requestedAt: new Date().toISOString(),
          sourceWarehouse: srcW.name, destinationWarehouse: dstW.name,
          sourceBranchId: srcW.branchId, destinationBranchId: dstW.branchId, notes: String(body.notes || ''),
          items: (body.items || []).map(function (it) {
            var p = state.products.find(function (row) { return row.id === it.productId; });
            return { productId: it.productId, sku: p ? p.sku : 'SKU', productName: p ? p.name : 'صنف', unitName: 'قطعة', quantity: Number(it.quantity || 1), dispatchedQuantity: 0, receivedQuantity: 0 };
          })
        };
        state.transfers.unshift(newTr);
        saveState(state);
        return jsonResponse(newTr, 201);
      }
      return jsonResponse({
        transfers: state.transfers,
        sources: state.warehouses.map(function (w) { return { id: w.id, name: w.name, branchName: state.branches[0].name, isDistributionCenter: w.id === WH_MAIN }; }),
        destinations: state.warehouses.map(function (w) { return { id: w.id, name: w.name, branchName: state.branches[1] ? state.branches[1].name : state.branches[0].name }; }),
        products: state.products.map(function (p) { return { id: p.id, name: p.name, sku: p.sku, unitId: UNIT_PCS, unitName: 'قطعة' }; }),
        balances: state.products.map(function (p) { return { warehouseId: WH_MAIN, productId: p.id, available: p.stock }; }),
        canCreate: true,
        actorBranchId: null
      });
    }

    // Purchases Orders & Receipts
    if (pathname === '/api/purchases/orders') {
      if (method === 'POST') {
        var poSup = state.suppliers.find(function (s) { return s.id === body.supplierId; }) || state.suppliers[0];
        var newPo = {
          id: newUuid(), orderNumber: 'PO-2026-' + (state.poCounter++), status: 'DRAFT',
          supplierId: poSup.id, supplierName: poSup.name, warehouseId: body.warehouseId || WH_MAIN, branchId: body.branchId || BRANCH_MAIN,
          items: (body.items || []).map(function (it) {
            var p = state.products.find(function (row) { return row.id === it.productId; });
            return { productId: it.productId, unitId: it.unitId || UNIT_PCS, quantity: Number(it.quantity || 1), unitCost: Number(it.unitCost || 0), receivedQuantity: 0, name: p ? p.name : 'صنف', trackBatches: Boolean(p && p.trackBatches) };
          })
        };
        state.purchaseOrders.unshift(newPo);
        saveState(state);
        return jsonResponse(newPo, 201);
      }
      if (method === 'PATCH') {
        var foundPo = state.purchaseOrders.find(function (o) { return o.id === body.id; });
        if (foundPo && body.status) { foundPo.status = body.status; saveState(state); }
        return jsonResponse(foundPo || { ok: true });
      }
      return jsonResponse({ orders: state.purchaseOrders, suppliers: state.suppliers });
    }

    if (pathname === '/api/purchases/receipts') {
      var rPo = state.purchaseOrders.find(function (o) { return o.id === body.purchaseOrderId; });
      (body.items || []).forEach(function (it) {
        var p = state.products.find(function (row) { return row.id === it.productId; });
        if (p) p.stock = Number(p.stock || 0) + Number(it.quantity || 0);
        if (rPo) {
          var line = rPo.items.find(function (l) { return l.productId === it.productId; });
          if (line) line.receivedQuantity = Number(line.receivedQuantity || 0) + Number(it.quantity || 0);
        }
      });
      if (rPo) {
        var allRec = rPo.items.every(function (l) { return Number(l.receivedQuantity || 0) >= Number(l.quantity || 0); });
        rPo.status = allRec ? 'RECEIVED' : 'PARTIALLY_RECEIVED';
      }
      saveState(state);
      return jsonResponse({ id: newUuid(), status: 'POSTED' }, 201);
    }

    // Online Orders, Couriers, Finance & Import
    if (pathname === '/api/online/couriers') {
      if (method === 'POST' || method === 'PATCH') {
        var newC = { id: body.id || newUuid(), name: String(body.name || 'مندوب توصيل'), phone: String(body.phone || ''), branch_id: body.branchId || BRANCH_MAIN, active: body.active !== false, balance: 0 };
        state.couriers.unshift(newC);
        saveState(state);
        return jsonResponse(newC, 201);
      }
      return jsonResponse({ couriers: state.couriers });
    }

    if (pathname === '/api/online/finance') {
      var tx = { id: newUuid(), courierId: body.courierId, kind: body.kind, amount: Number(body.amount || 0), notes: String(body.notes || ''), created_at: new Date().toISOString() };
      state.courierTransactions.unshift(tx);
      var cObj = state.couriers.find(function (c) { return c.id === body.courierId; });
      if (cObj) cObj.balance = Math.max(0, Number(cObj.balance || 0) - Number(body.amount || 0));
      saveState(state);
      return jsonResponse(tx, 201);
    }

    if (pathname === '/api/online/import') {
      var imp = Array.isArray(body.orders) ? body.orders : [];
      var results = imp.map(function (o, idx) {
        var onl = { id: newUuid(), order_number: 'ONL-' + (2082 + state.onlineOrders.length), branch_id: BRANCH_MAIN, warehouse_id: o.warehouseId || WH_MAIN, customer_name: o.customerName || 'عميل', customer_phone: o.customerPhone || '', address: o.address || '', delivery_mode: o.deliveryMode || 'DELIVERY', platform: o.platform || 'IMPORT', status: 'DRAFT', shipping_total: Number(o.shippingTotal || 0), subtotal: 1000, total: 1000 + Number(o.shippingTotal || 0), version: 1, created_at: new Date().toISOString(), items: [], events: [] };
        state.onlineOrders.unshift(onl);
        return { index: idx, success: true, id: onl.id };
      });
      saveState(state);
      return jsonResponse({ imported: results.length, failed: 0, results: results }, 201);
    }

    if (pathname.indexOf('/api/online/') === 0) {
      var onlId = pathname.split('/')[3];
      var onlOrd = state.onlineOrders.find(function (o) { return o.id === onlId; });
      if (!onlOrd) return jsonResponse({ error: 'الطلب غير موجود.' }, 404);
      if (method === 'GET') return jsonResponse({ order: onlOrd, events: onlOrd.events || [] });
      if (method === 'PATCH') {
        Object.assign(onlOrd, { customer_name: body.customerName || onlOrd.customer_name, customer_phone: body.customerPhone || onlOrd.customer_phone, address: body.address || onlOrd.address, notes: body.notes ?? onlOrd.notes, version: (onlOrd.version || 1) + 1 });
        saveState(state);
        return jsonResponse({ ok: true, order: onlOrd });
      }
      var mapAct = { confirm: 'CONFIRMED', prepare: 'PREPARED', assign: 'ASSIGNED', unassign: 'PREPARED', dispatch: 'OUT_FOR_DELIVERY', deliver: 'DELIVERED', cancel: 'CANCELLED', 'request-return': 'RETURN_PENDING', 'receive-return': 'RETURNED' };
      if (body.action && mapAct[body.action]) {
        onlOrd.status = mapAct[body.action];
        onlOrd.version = (onlOrd.version || 1) + 1;
        if (body.action === 'assign' && body.courierId) {
          var cr = state.couriers.find(function (c) { return c.id === body.courierId; });
          onlOrd.courier_id = body.courierId;
          onlOrd.courier_name = cr ? cr.name : null;
          onlOrd.courier_phone = cr ? cr.phone : null;
        }
        onlOrd.events = onlOrd.events || [];
        onlOrd.events.unshift({ id: newUuid(), action: body.action.toUpperCase(), notes: String(body.notes || ''), created_at: new Date().toISOString(), actor_name: state.actor.displayName });
        saveState(state);
      }
      return jsonResponse({ ok: true, order: onlOrd, trackingLink: BASE + '/track/demo' });
    }

    if (pathname === '/api/online') {
      if (method === 'POST') {
        var oItems = (body.items || []).map(function (it) {
          var pr = state.products.find(function (p) { return p.id === it.productId; });
          return { product_id: it.productId, product_name: pr ? pr.name : 'صنف', name: pr ? pr.name : 'صنف', quantity: Number(it.quantity || 1), unit_price: pr ? pr.price : 100, device_identity: {} };
        });
        var oSub = oItems.reduce(function (s, i) { return s + i.quantity * i.unit_price; }, 0);
        var oShip = Number(body.shippingTotal || 0);
        var createdOnl = {
          id: newUuid(), order_number: 'ONL-' + (2082 + state.onlineOrders.length), branch_id: BRANCH_MAIN, warehouse_id: body.warehouseId || WH_MAIN,
          customer_name: String(body.customerName || 'عميل'), customer_phone: String(body.customerPhone || ''), address: String(body.address || ''),
          delivery_mode: body.deliveryMode || 'DELIVERY', platform: body.platform || 'MANUAL', external_reference: body.externalReference || '',
          status: 'DRAFT', shipping_total: oShip, subtotal: oSub, total: Number((oSub * 1.14 + oShip).toFixed(2)),
          version: 1, notes: String(body.notes || ''), notifications_opt_in: Boolean(body.notificationsOptIn),
          created_at: new Date().toISOString(), items: oItems,
          events: [{ id: newUuid(), action: 'CREATED', notes: 'تم إنشاء الطلب', created_at: new Date().toISOString(), actor_name: state.actor.displayName }]
        };
        state.onlineOrders.unshift(createdOnl);
        saveState(state);
        return jsonResponse({ id: createdOnl.id, orderNumber: createdOnl.order_number, trackingLink: BASE + '/track/demo' }, 201);
      }
      var statusSummary = ['DRAFT','CONFIRMED','PREPARED','ASSIGNED','OUT_FOR_DELIVERY','DELIVERED','RETURN_PENDING','RETURNED','CANCELLED'].map(function (st) {
        return { status: st, count: state.onlineOrders.filter(function (o) { return o.status === st; }).length };
      });
      return jsonResponse({
        orders: state.onlineOrders,
        total: state.onlineOrders.length,
        page: 1,
        pageSize: 50,
        couriers: state.couriers,
        summary: statusSummary,
        products: state.products.map(function (p) { return { id: p.id, sku: p.sku, name: p.name, unit_name: 'قطعة' }; }),
        warehouses: state.warehouses,
        branches: state.branches,
        transactions: state.courierTransactions
      });
    }

    // Wallet Payments & SMS Matching
    if (pathname === '/api/payments/wallet') {
      if (method === 'PATCH') {
        var foundWt = state.walletTransfers.find(function (w) { return w.id === body.transferId; });
        if (foundWt) {
          foundWt.status = body.action === 'CONFIRM' ? 'CONFIRMED' : 'REJECTED';
          foundWt.verified_at = new Date().toISOString();
          foundWt.verified_by_name = state.actor.displayName;
          saveState(state);
        }
        return jsonResponse({ ok: true });
      }
      return jsonResponse({ transfers: state.walletTransfers, nextOffset: null, merchantPhone: '01000000000' });
    }

    if (pathname === '/api/payments/wallet/sms') {
      return jsonResponse({ ok: true, matched: true, message: 'تم تحليل رسالة التحويل ومطابقتها بنجاح.' });
    }

    // Sales Portal, Locations, Shipping, Turbo & Operations
    if (pathname === '/api/sales-portal/locations') {
      var gov = parsed.searchParams.get('government');
      return jsonResponse({ locations: gov ? state.operationsData.areas.filter(function (a) { return String(a.parent_id) === String(gov); }) : state.operationsData.governments });
    }

    if (pathname === '/api/sales-portal/shipping') {
      var rGov = parsed.searchParams.get('governmentId');
      var rArea = parsed.searchParams.get('areaId');
      var matchRate = state.operationsData.rates.find(function (r) { return String(r.government_id) === String(rGov) && (String(r.area_id) === String(rArea) || String(r.area_id) === '0'); });
      return jsonResponse({ amount: matchRate ? Number(matchRate.amount) : 65 });
    }

    if (pathname === '/api/sales-portal') {
      if (method === 'POST') {
        var spOrder = { id: newUuid(), order_number: 'ONL-' + (2082 + state.onlineOrders.length), branch_id: BRANCH_MAIN, warehouse_id: body.warehouseId || WH_MAIN, customer_name: body.customerName, customer_phone: body.customerPhone, address: body.address, delivery_mode: 'DELIVERY', platform: 'SALES_PORTAL', status: 'DRAFT', shipping_total: Number(body.shippingTotal || 0), subtotal: Number(body.expectedTotal || 0), total: Number(body.expectedTotal || 0), version: 1, created_at: new Date().toISOString(), items: [], events: [] };
        state.onlineOrders.unshift(spOrder);
        saveState(state);
        return jsonResponse({ id: spOrder.id, orderNumber: spOrder.order_number }, 201);
      }
      return jsonResponse({
        actor: { id: state.actor.id, name: state.actor.displayName },
        warehouseId: WH_MAIN,
        warehouses: state.warehouses,
        products: state.products.filter(function (p) { return !p.archivedAt; }).map(function (p) {
          return { id: p.id, sku: p.sku, name: p.name, unit: 'قطعة', unitPrice: p.price, taxRate: p.taxRate, available: p.stock, condition: (p.deviceDetails && p.deviceDetails.condition) || 'NEW', color: (p.deviceDetails && p.deviceDetails.color) || '', storageGb: (p.deviceDetails && p.deviceDetails.storageGb) || '', identified: false };
        }),
        orders: state.onlineOrders,
        hasMore: false,
        summary: { total: state.onlineOrders.length, delivered: state.onlineOrders.filter(function (o) { return o.status === 'DELIVERED'; }).length, delivered_total: 0, in_transit: state.onlineOrders.filter(function (o) { return o.status === 'OUT_FOR_DELIVERY'; }).length, return_pending: 0, returned: 0, returned_total: 0, preparing: state.onlineOrders.filter(function (o) { return ['DRAFT','CONFIRMED','PREPARED','ASSIGNED'].includes(o.status); }).length, cancelled: 0 }
      });
    }

    if (pathname === '/api/shipping/turbo' || pathname === '/api/shipping/turbo/settings') {
      if (method === 'POST') {
        state.turboSettings = Object.assign({}, state.turboSettings, body || {});
        saveState(state);
      }
      return jsonResponse(state.turboSettings);
    }

    if (pathname === '/api/operations') {
      var opTab = parsed.searchParams.get('tab') || 'alerts';
      if (method === 'POST') {
        if (body.action === 'rate') {
          var gObj = state.operationsData.governments.find(function (g) { return String(g.id) === String(body.governmentId); });
          var aObj = state.operationsData.areas.find(function (a) { return String(a.id) === String(body.areaId); });
          state.operationsData.rates.unshift({ id: newUuid(), government_id: body.governmentId, government: gObj ? gObj.name : 'القاهرة', area_id: body.areaId || '0', area: aObj ? aObj.name : 'كل المناطق', amount: Number(body.amount || 65), active: body.active !== false, version: 1 });
        } else if (body.action === 'inspection') {
          var iProd = state.products.find(function (p) { return p.id === body.productId; }) || state.products[0];
          state.operationsData.inspections.unshift({ id: newUuid(), name: iProd.name, sku: iProd.sku, inspector: state.actor.displayName, created_at: new Date().toISOString(), identity: iProd.deviceDetails || {}, checks: body.checks || {}, notes: String(body.notes || ''), photos: [] });
        } else if (body.action === 'device-review') {
          var vProd = state.products.find(function (p) { return p.id === body.productId; }) || state.products[0];
          state.operationsData.verifications.unshift({ id: newUuid(), name: vProd.name, sku: vProd.sku, imei: body.imei || '', source: body.source, result: body.result, fee_amount: body.feeAmount || null, reviewer: state.actor.displayName, checked_at: body.checkedAt || new Date().toISOString(), created_at: new Date().toISOString(), reference: body.reference || '', notes: body.notes || '' });
        } else if (body.action === 'alert-settings') {
          state.operationsData.alertSettings = Object.assign({}, state.operationsData.alertSettings, body);
        }
        saveState(state);
        return jsonResponse({ ok: true }, 201);
      }
      var opRows = opTab === 'rates' ? state.operationsData.rates : opTab === 'inspections' ? state.operationsData.inspections : opTab === 'verification' ? state.operationsData.verifications : opTab === 'service' ? state.operationsData.warranties : [];
      return jsonResponse({
        branchId: BRANCH_MAIN,
        branches: state.branches,
        permissions: state.actor.permissions,
        products: state.products.map(function (p) { return { id: p.id, name: p.name, sku: p.sku, device_details: p.deviceDetails || {} }; }),
        governments: state.operationsData.governments,
        areas: state.operationsData.areas,
        users: state.users.map(function (u) { return { id: u.id, name: u.displayName }; }),
        rules: state.operationsData.commissionRules,
        settings: state.operationsData.alertSettings,
        collections: [],
        pending: [],
        candidates: [],
        cases: state.operationsData.serviceCases,
        rows: opRows
      });
    }

    // Support Tickets & Thread Detail
    if (pathname.indexOf('/api/support/') === 0) {
      var supId = pathname.split('/')[3];
      var foundTkt = state.supportTickets.find(function (t) { return t.id === supId; });
      if (!foundTkt) return jsonResponse({ error: 'التذكرة غير موجودة.' }, 404);
      if (method === 'GET') {
        return jsonResponse({ ticket: foundTkt, messages: foundTkt.messages || [], events: foundTkt.events || [], canViewAll: true, actorId: state.actor.id });
      }
      if (method === 'POST') {
        foundTkt.messages.push({ id: newUuid(), message: String(body.message || 'تمت المتابعة'), messageType: 'USER', createdAt: new Date().toISOString(), authorId: state.actor.id, authorName: state.actor.displayName, attachments: [] });
        foundTkt.updatedAt = new Date().toISOString();
        saveState(state);
        return jsonResponse({ ok: true }, 201);
      }
      if (method === 'PATCH') {
        if (body.action === 'status' && body.status) foundTkt.status = body.status;
        if (body.action === 'priority' && body.priority) foundTkt.priority = body.priority;
        if (body.action === 'assign') {
          foundTkt.assignedTo = body.assigneeId || null;
          var ag = state.users.find(function (u) { return u.id === body.assigneeId; });
          foundTkt.assigneeName = ag ? ag.displayName : null;
        }
        if (body.action === 'approve') {
          foundTkt.status = body.approved ? 'OPEN' : 'REJECTED';
          foundTkt.approvalNote = body.note || null;
        }
        foundTkt.updatedAt = new Date().toISOString();
        saveState(state);
        return jsonResponse({ ok: true, ticket: foundTkt });
      }
    }

    if (pathname === '/api/support') {
      if (method === 'POST') {
        var tNum = String(state.ticketCounter++);
        var refCode = 'SR-' + tNum.padStart(6, '0');
        var createdTkt = {
          id: newUuid(), ticketNumber: tNum, reference: refCode, branchId: body.branchId || BRANCH_MAIN, branchName: state.branches[0].name,
          subject: String(body.subject || 'تذكرة دعم'), category: body.category || 'GENERAL', priority: body.priority || 'NORMAL',
          status: 'OPEN', description: String(body.description || ''), requiresApproval: false,
          createdBy: state.actor.id, creatorName: state.actor.displayName, assignedTo: null, assigneeName: null,
          approvedBy: null, approverName: null, approvalNote: null,
          createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
          dueAt: new Date(Date.now() + 24 * 3600000).toISOString(), firstResponseAt: null, resolvedAt: null,
          messages: [{ id: newUuid(), message: String(body.description || body.subject || ''), messageType: 'USER', createdAt: new Date().toISOString(), authorId: state.actor.id, authorName: state.actor.displayName, attachments: [] }],
          events: [{ id: newUuid(), eventType: 'CREATED', previousValue: null, nextValue: 'OPEN', note: null, createdAt: new Date().toISOString(), actorId: state.actor.id, actorName: state.actor.displayName }]
        };
        state.supportTickets.unshift(createdTkt);
        saveState(state);
        return jsonResponse({ id: createdTkt.id, ticket: createdTkt }, 201);
      }
      return jsonResponse({
        tickets: state.supportTickets,
        agents: state.users.map(function (u) { return { id: u.id, displayName: u.displayName }; }),
        branches: state.branches,
        actorId: state.actor.id,
        canViewAll: true
      });
    }

    // Assistant
    if (pathname === '/api/assistant') {
      var todayAmt = state.dailySales[state.dailySales.length - 1].total;
      if (method === 'GET') {
        return jsonResponse({
          status: 'ready',
          hasGeminiKey: false,
          actor: state.loggedIn ? Object.assign({}, state.actor, { canSales: true, canInventory: true, canShifts: true }) : null,
          stats: state.loggedIn ? {
            salesToday: { total: todayAmt, count: state.sales.length },
            salesMonth: { total: 333150, count: 61 },
            lowStockCount: state.products.filter(function (p) { return !p.archivedAt && p.stock <= p.minStock; }).length,
            totalProductsCount: state.products.length,
            openShiftsCount: state.shifts.filter(function (s) { return s.status === 'OPEN'; }).length,
            openTicketsCount: state.supportTickets.filter(function (t) { return !['CLOSED','REJECTED','RESOLVED'].includes(t.status); }).length
          } : null,
          categories: ['GENERAL', 'TECHNICAL', 'ACCESS', 'SALES', 'INVENTORY', 'CUSTOMER', 'OTHER'],
          priorities: ['NORMAL', 'IMPORTANT', 'URGENT', 'CRITICAL']
        });
      }
      if (body.action === 'quick_report') {
        if (body.reportType === 'sales') return jsonResponse({ type: 'sales', sales: { todayTotal: todayAmt, monthTotal: 333150, count: state.sales.length } });
        if (body.reportType === 'inventory') return jsonResponse({ type: 'inventory', inventory: { totalProducts: state.products.length, lowStock: state.products.filter(function (p) { return p.stock <= p.minStock; }) } });
        return jsonResponse({ type: 'shifts', shifts: state.shifts.filter(function (s) { return s.status === 'OPEN'; }) });
      }
      if (body.action === 'create_ticket') {
        var aNum = String(state.ticketCounter++);
        var aTkt = { id: newUuid(), reference: 'SR-' + aNum.padStart(6, '0'), subject: body.subject || 'شكوى', statusArabic: 'مفتوحة' };
        return jsonResponse({ success: true, ticket: aTkt }, 201);
      }
      if (body.action === 'query_ticket') {
        var qt = state.supportTickets[0];
        return jsonResponse(qt ? { found: true, ticket: { reference: qt.reference, subject: qt.subject, statusArabic: 'مفتوحة', categoryArabic: 'دعم فني', priorityArabic: 'مهمة', branchName: qt.branchName, createdAt: qt.createdAt, assigneeName: qt.assigneeName || 'فريق الدعم', description: qt.description, messages: qt.messages } } : { found: false, message: 'لم يتم العثور على تذكرة بهذا الرقم.' });
      }
      var msg = String((body && body.message) || '').trim();
      var replyText = !state.loggedIn
        ? '🔒 **تنبيه أمني:** يرجى تسجيل الدخول أولاً لعرض تقارير المبيعات والمخزون والورديات.'
        : 'أهلاً بك يا ' + state.actor.displayName + '! 🤖✨\n\n' +
          '• 💰 **مبيعات اليوم:** **' + todayAmt.toLocaleString('en-US') + ' ج.م**\n' +
          '• 📦 **الأصناف المسجلة:** **' + state.products.length + ' أصناف** (' + state.products.filter(function (p) { return p.stock <= p.minStock; }).length + ' تحت حد الأمان)\n' +
          '• 💼 **الورديات المفتوحة:** **' + state.shifts.filter(function (s) { return s.status === 'OPEN'; }).length + ' وردية**\n' +
          '• 🎫 **تذاكر الدعم المفتوحة:** **' + state.supportTickets.length + ' تذكرة**';
      return jsonResponse({
        reply: replyText,
        suggestedActions: ['📊 تقرير مبيعات اليوم', '📦 فحص النواقص في المخزون', '💼 الورديات المفتوحة']
      });
    }

    // Financial Summary, Statements & All 22 Reports
    if (pathname === '/api/finance/summary') {
      return jsonResponse({
        balances: [
          { code: '1010', name: 'النقدية بالخزينة', accountType: 'ASSET', debit: 142798, credit: 0, balance: 142798 },
          { code: '1020', name: 'الحسابات البنكية', accountType: 'ASSET', debit: 215000, credit: 0, balance: 215000 },
          { code: '1200', name: 'ذمم العملاء', accountType: 'ASSET', debit: 18400, credit: 0, balance: 18400 },
          { code: '2100', name: 'ذمم الموردين', accountType: 'LIABILITY', debit: 0, credit: 42000, balance: 42000 },
          { code: '3000', name: 'رأس المال', accountType: 'EQUITY', debit: 0, credit: 240348, balance: 240348 },
          { code: '4000', name: 'إيرادات المبيعات', accountType: 'REVENUE', debit: 0, credit: 333150, balance: 333150 },
          { code: '5000', name: 'تكلفة البضاعة المباعة', accountType: 'EXPENSE', debit: 214800, credit: 0, balance: 214800 },
          { code: '5200', name: 'المصروفات التشغيلية', accountType: 'EXPENSE', debit: 24500, credit: 0, balance: 24500 }
        ]
      });
    }

    if (pathname === '/api/finance/statements') {
      var fFrom = parsed.searchParams.get('from') || new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
      var fTo = parsed.searchParams.get('to') || new Date().toISOString().slice(0, 10);
      var tb = [
        { id: ACC_CASH, code: '1010', name: 'النقدية بالخزينة', accountType: 'ASSET', openingBalance: 95000, periodDebit: 47798, periodCredit: 0, periodBalance: 47798, closingDebit: 142798, closingCredit: 0, closingBalance: 142798 },
        { id: ACC_BANK, code: '1020', name: 'الحسابات البنكية', accountType: 'ASSET', openingBalance: 165000, periodDebit: 50000, periodCredit: 0, periodBalance: 50000, closingDebit: 215000, closingCredit: 0, closingBalance: 215000 },
        { id: ACC_AR, code: '1200', name: 'ذمم العملاء', accountType: 'ASSET', openingBalance: 18400, periodDebit: 0, periodCredit: 0, periodBalance: 0, closingDebit: 18400, closingCredit: 0, closingBalance: 18400 },
        { id: ACC_AP, code: '2100', name: 'ذمم الموردين', accountType: 'LIABILITY', openingBalance: 42000, periodDebit: 0, periodCredit: 0, periodBalance: 0, closingDebit: 0, closingCredit: 42000, closingBalance: 42000 },
        { id: ACC_EQ, code: '3000', name: 'رأس المال', accountType: 'EQUITY', openingBalance: 240348, periodDebit: 0, periodCredit: 0, periodBalance: 0, closingDebit: 0, closingCredit: 240348, closingBalance: 240348 },
        { id: ACC_REV, code: '4000', name: 'إيرادات المبيعات', accountType: 'REVENUE', openingBalance: 0, periodDebit: 0, periodCredit: 333150, periodBalance: 333150, closingDebit: 0, closingCredit: 333150, closingBalance: 333150 },
        { id: ACC_COGS, code: '5000', name: 'تكلفة البضاعة المباعة', accountType: 'EXPENSE', openingBalance: 0, periodDebit: 214800, periodCredit: 0, periodBalance: 214800, closingDebit: 214800, closingCredit: 0, closingBalance: 214800 },
        { id: ACC_EXP, code: '5200', name: 'المصروفات التشغيلية', accountType: 'EXPENSE', openingBalance: 0, periodDebit: 24500, periodCredit: 0, periodBalance: 24500, closingDebit: 24500, closingCredit: 0, closingBalance: 24500 }
      ];
      return jsonResponse({
        from: fFrom, to: fTo, branchId: null,
        trialBalance: { accounts: tb, totals: { periodDebit: 337098, periodCredit: 333150, closingDebit: 615498, closingCredit: 615498, balanced: true } },
        profitAndLoss: { revenue: tb.filter(function (a) { return a.accountType === 'REVENUE'; }), expenses: tb.filter(function (a) { return a.accountType === 'EXPENSE'; }), totalRevenue: 333150, totalExpenses: 239300, netIncome: 93850 },
        balanceSheet: { assets: tb.filter(function (a) { return a.accountType === 'ASSET'; }), liabilities: tb.filter(function (a) { return a.accountType === 'LIABILITY'; }), equity: tb.filter(function (a) { return a.accountType === 'EQUITY'; }), cumulativeEarnings: 93850, totalAssets: 376198, totalLiabilities: 42000, totalEquity: 334198, liabilitiesAndEquityTotal: 376198, balanced: true },
        aging: {
          receivables: { openCount: 1, bucket0_30: 18400, bucket31_60: 0, bucket61_90: 0, bucket90Plus: 0, totalOutstanding: 18400 },
          payables: { openCount: 1, bucket0_30: 42000, bucket31_60: 0, bucket61_90: 0, bucket90Plus: 0, totalOutstanding: 42000 }
        },
        journalLines: {
          rows: [
            { id: newUuid(), entryNumber: 'JE-2026-001', entryDate: fTo, memo: 'قيد مبيعات معتمد', accountCode: '1010', accountName: 'النقدية بالخزينة', debit: 17798, credit: 0 },
            { id: newUuid(), entryNumber: 'JE-2026-001', entryDate: fTo, memo: 'قيد مبيعات معتمد', accountCode: '4000', accountName: 'إيرادات المبيعات', debit: 0, credit: 17798 }
          ],
          limit: 50, offset: 0, hasMore: false
        }
      });
    }

    if (pathname === '/api/reports/sales') {
      return jsonResponse({
        from: state.dailySales[0].day, to: state.dailySales[state.dailySales.length - 1].day,
        rows: state.dailySales.map(function (d) { return { day: d.day, saleCount: 4, grossTotal: d.total, returnsTotal: 0, netTotal: d.total, total: d.total, discountTotal: 0, taxTotal: Math.round(d.total * 0.12) }; }).reverse()
      });
    }

    if (pathname === '/api/reports/operations') {
      var rid = parsed.searchParams.get('reportId') || 'report-daily';
      var repRows = [];
      if (rid === 'report-branch-sales') {
        repRows = [{ id: BRANCH_MAIN, name: state.branches[0].name, count: 42 + state.sales.length, total: 248900 }, { id: BRANCH_ZAMALEK, name: state.branches[1].name, count: 19, total: 84250 }];
      } else if (rid === 'report-products' || rid === 'report-margin') {
        repRows = state.products.map(function (p) { return { name: p.name, code: p.sku, unit: 'قطعة', quantity: 5, total: p.price * 5, gross_profit: (p.price - p.cost) * 5 }; });
      } else if (rid === 'report-payment-methods') {
        repRows = [{ name: 'CASH', count: 28, total: 192400 }, { name: 'CARD', count: 19, total: 118500 }, { name: 'WALLET', count: 6, total: 22250 }];
      } else if (rid.indexOf('shift') !== -1 || rid.indexOf('cash') !== -1) {
        repRows = state.shifts.map(function (s) { return { name: s.cashierName, branch: s.branchName, register: s.registerName, status: s.status, expected: s.expectedCash, actual: s.actualCash ?? s.expectedCash, variance: s.variance ?? 0, amount: s.expectedCash }; });
      } else if (rid.indexOf('online') !== -1 || rid === 'report-delivery') {
        repRows = state.onlineOrders.map(function (o) { return { code: o.order_number, platform: o.platform, customer: o.customer_name, status: o.status, total: o.total, netProfit: Math.round(o.total * 0.22) }; });
      } else if (rid.indexOf('return') !== -1) {
        repRows = state.returns.map(function (r) { return { code: r.returnNumber, sale: r.saleNumber, method: r.refundMethod, total: r.total, status: r.status }; });
      } else {
        repRows = state.dailySales.map(function (d) { return { name: d.day, count: 5, total: d.total, discounts: 0, tax: Math.round(d.total * 0.12) }; }).reverse();
      }
      return jsonResponse({ reportId: rid, from: state.dailySales[0].day, to: state.dailySales[state.dailySales.length - 1].day, rows: repRows, hasMore: false });
    }

    // All 40+ ERP Resources & All 29 Actions
    if (pathname.indexOf('/api/resources/') === 0) {
      var resKey = decodeURIComponent(pathname.split('/')[3] || '');
      var resDef = SCHEMAS.resources[resKey];
      if (!resDef) return jsonResponse({ error: 'السجل المطلوب غير متاح.' }, 404);
      var rowsList = resourceRowsFor(state, resKey);
      if (method === 'POST') {
        var createdRow = Object.assign({ id: newUuid(), created_at: new Date().toISOString() }, body);
        if (resKey === 'tables') {
          createdRow.branchId = createdRow.branch_id || BRANCH_MAIN;
          createdRow.status = createdRow.status || 'AVAILABLE';
        }
        if (resKey === 'warehouses') createdRow.branchId = createdRow.branch_id || BRANCH_MAIN;
        if (resKey === 'restaurant-modifiers') createdRow.priceDelta = Number(createdRow.price_delta || 0);
        rowsList.unshift(createdRow);
        saveState(state);
        return jsonResponse(createdRow, 201);
      }
      if (method === 'PATCH') {
        var rIdx = rowsList.findIndex(function (r) { return r.id === body.id; });
        if (rIdx >= 0) {
          rowsList[rIdx] = Object.assign({}, rowsList[rIdx], body);
          saveState(state);
          return jsonResponse(rowsList[rIdx]);
        }
        return jsonResponse({ error: 'السجل غير موجود.' }, 404);
      }
      return jsonResponse({
        resource: resKey,
        title: { ar: resDef.ar, en: resDef.en },
        fields: resDef.fields,
        rows: rowsList,
        lookups: buildLookups(state),
        hasMore: false,
        canWrite: resDef.write,
        canEdit: resDef.write,
        commands: resKey === 'campaigns' ? [{ action: 'campaign-queue', ar: 'تجهيز قائمة الإرسال', en: 'Queue recipients', statuses: ['DRAFT', 'QUEUED', ''] }] : []
      });
    }

    if (pathname.indexOf('/api/actions/') === 0) {
      var actKey = decodeURIComponent(pathname.split('/')[3] || '');
      var actDef = SCHEMAS.actions[actKey];
      if (!actDef) return jsonResponse({ error: 'العملية غير متاحة.' }, 404);
      if (method === 'GET') {
        return jsonResponse({
          ar: actDef.ar, en: actDef.en, history: actDef.history,
          fields: actDef.fields, noteAr: actDef.noteAr, noteEn: actDef.noteEn,
          lookups: buildLookups(state)
        });
      }
      var histList = resourceRowsFor(state, actDef.history);
      var outPayload = { id: newUuid(), ok: true, status: 'COMPLETED' };
      if (actKey === 'gift-issue') {
        var gCode = 'GIFT-' + Math.random().toString(36).slice(2, 6).toUpperCase() + '-' + Math.random().toString(36).slice(2, 6).toUpperCase() + '-' + Math.random().toString(36).slice(2, 6).toUpperCase();
        histList.unshift({ id: outPayload.id, branch_id: body.branchId || BRANCH_MAIN, masked_code: 'GIFT-****-****-' + gCode.slice(-4), initial_amount: Number(body.amount || 500), balance: Number(body.amount || 500), expires_on: body.expiresOn || '2027-12-31', active: true, created_at: new Date().toISOString().slice(0, 10) });
        outPayload.giftCode = gCode;
      } else if (actKey === 'bank-reconcile') {
        histList.unshift({ id: outPayload.id, bank_id: body.bankId || BANK_1, branch_id: body.branchId || BRANCH_MAIN, statement_date: body.date || new Date().toISOString().slice(0, 10), statement_balance: Number(body.statementBalance || 0), ledger_balance: Number(body.statementBalance || 0), difference: 0, status: 'COMPLETED' });
        outPayload.difference = 0;
      } else if (actKey === 'stock-count') {
        var scProd = state.products.find(function (p) { return p.id === body.productId; });
        var expQ = Number(body.expectedQuantity || 0);
        var cntQ = Number(body.countedQuantity || 0);
        if (scProd) scProd.stock = Math.max(0, cntQ);
        histList.unshift({ id: outPayload.id, warehouse_id: body.warehouseId || WH_MAIN, product_id: body.productId, expected_quantity: expQ, counted_quantity: cntQ, variance: cntQ - expQ, notes: body.notes || '', created_at: new Date().toISOString() });
      } else if (actKey === 'reservation-create') {
        histList.unshift({ id: outPayload.id, token: newUuid().replace(/-/g, ''), guest_name: body.guestName || 'ضيف', guest_phone: body.guestPhone || '', branch_id: BRANCH_MAIN, table_id: body.tableId || TBL_2, party_size: Number(body.partySize || 2), reserved_at: body.startsAt || new Date().toISOString(), ends_at: new Date(Date.now() + Number(body.duration || 90) * 60000).toISOString(), status: 'CONFIRMED' });
      } else if (actKey === 'reservation-cancel') {
        var rc = state.reservations.find(function (r) { return r.id === body.id; });
        if (rc) rc.status = body.status || 'CANCELLED';
      } else if (actKey === 'journal' || actKey === 'expense' || actKey === 'income') {
        histList.unshift({ id: outPayload.id, entry_number: 'JE-' + String(Date.now()).slice(-6), branch_id: body.branchId || BRANCH_MAIN, entry_date: body.date || new Date().toISOString().slice(0, 10), memo: body.memo || actDef.ar, status: 'POSTED' });
      } else if (actKey === 'hr-checkin') {
        histList.unshift({ id: outPayload.id, employee_id: body.employeeId, clock_in_at: new Date().toISOString(), clock_out_at: null });
      } else if (actKey === 'hr-checkout') {
        var openAtt = histList.find(function (a) { return a.employee_id === body.employeeId && !a.clock_out_at; });
        if (openAtt) openAtt.clock_out_at = new Date().toISOString();
      } else if (actKey === 'leave-request') {
        histList.unshift({ id: outPayload.id, employee_id: body.employeeId, leave_type: body.leaveType || 'ANNUAL', starts_on: body.from, ends_on: body.to, status: 'PENDING' });
      } else if (actKey === 'leave-decision') {
        var lv = histList.find(function (l) { return l.id === body.id; });
        if (lv) lv.status = body.status || 'APPROVED';
      } else if (actKey === 'payroll-run') {
        var emp = state.employees.find(function (e) { return e.id === body.employeeId; });
        var gross = emp ? Number(emp.salary || 10000) : 10000;
        var ded = Number(body.deductions || 0);
        histList.unshift({ id: outPayload.id, employee_id: body.employeeId, period_start: body.from, period_end: body.to, gross_pay: gross, deductions: ded, net_pay: Math.max(0, gross - ded), status: 'DRAFT' });
      } else if (actKey === 'payroll-approve') {
        var prRow = histList.find(function (p) { return p.id === body.id; });
        if (prRow) prRow.status = 'APPROVED';
      } else {
        histList.unshift(Object.assign({ id: outPayload.id, status: 'COMPLETED', created_at: new Date().toISOString() }, body));
      }
      saveState(state);
      return jsonResponse(outPayload, 201);
    }

    if (pathname.indexOf('/api/campaigns/') === 0 && pathname.endsWith('/dispatch')) {
      return jsonResponse({ ok: true, sent: 2, failed: 0 });
    }

    // Admin / Backend Console APIs
    if (pathname === '/api/admin/access') {
      if (method === 'POST') {
        if (body.action === 'unlock') state.backendAccess.unlocked = true;
        if (body.action === 'configure') {
          state.backendAccess.enabled = Boolean(body.enabled);
          state.backendAccess.sessionDurationMinutes = Number(body.sessionDurationMinutes || 30);
          state.backendAccess.unlocked = true;
        }
        saveState(state);
      }
      return jsonResponse(state.backendAccess);
    }

    if (pathname === '/api/admin/account-password') {
      return jsonResponse({ ok: true });
    }

    if (pathname === '/api/admin/backup') {
      if (method === 'POST') {
        state.lastBackupAt = new Date().toISOString();
        saveState(state);
        var snap = JSON.stringify({ exportedAt: state.lastBackupAt, company: state.appSettings.company, branches: state.branches, products: state.products, sales: state.sales, customers: state.customers }, null, 2);
        var ext = body.format === 'json' ? '-snapshot.json' : '.dump';
        return new Response(snap, {
          status: 200,
          headers: {
            'Content-Type': body.format === 'json' ? 'application/json' : 'application/octet-stream',
            'Content-Disposition': 'attachment; filename="nexus-pos-' + new Date().toISOString().slice(0, 10) + ext + '"'
          }
        });
      }
      return jsonResponse({ configured: true, lastExport: state.lastBackupAt, maxArchiveMB: 64 });
    }

    if (pathname === '/api/admin/grants') {
      if (body.action === 'grant') {
        var uGrant = state.users.find(function (u) { return u.id === body.userId; });
        if (uGrant) {
          uGrant.grants = uGrant.grants || [];
          uGrant.grants.unshift({ id: newUuid(), permission: body.permission, startsAt: body.startsAt, expiresAt: body.expiresAt, note: body.note || '', active: true });
          saveState(state);
        }
      } else if (body.action === 'revoke') {
        state.users.forEach(function (u) { u.grants = (u.grants || []).filter(function (g) { return g.id !== body.grantId; }); });
        saveState(state);
      }
      return jsonResponse({ ok: true });
    }

    if (pathname === '/api/admin/devices') {
      if (method === 'POST' || method === 'PATCH') {
        var dObj = state.devices.find(function (d) { return d.id === body.id || d.device_fingerprint === body.deviceFingerprint; });
        if (dObj && body.status) dObj.status = body.status;
        saveState(state);
        return jsonResponse({ ok: true });
      }
      return jsonResponse({ enforcement: 'off', devices: state.devices });
    }

    if (pathname === '/api/admin/overview') {
      return jsonResponse({
        actor: { username: state.actor.username, displayName: state.actor.displayName },
        capabilities: {
          license: true, manage: true, maintenance: true, users: true,
          userManagement: true, applicationSettings: true, branchSettings: true,
          backup: true, audit: true
        },
        grantablePermissions: ALL_PERMISSIONS,
        database: {
          status: 'connected',
          name: 'gerges_pos',
          version: 'PostgreSQL 16.4',
          size: '42 MB',
          encoding: 'UTF8',
          checkedAt: new Date().toISOString()
        },
        counts: {
          users: String(state.users.length),
          branches: String(state.branches.length),
          products: String(state.products.filter(function (p) { return !p.archivedAt; }).length),
          sales: String(state.sales.length + 59),
          auditLogs: String((state.resourcesData.audit || []).length + 120),
          notifications: String(state.notifications.filter(function (n) { return !n.readAt; }).length)
        },
        maintenance: state.maintenance,
        activity: (state.resourcesData.audit || []).map(function (a) { return { action: a.action, entityType: a.entity_type, username: a.username || 'admin', createdAt: a.created_at }; }),
        applicationSettings: state.appSettings,
        googleAuth: {
          configured: true, frontendConfigured: true, backendConfigured: true,
          idsMatch: true, clientIdPreview: 'nexus-oauth…apps.googleusercontent.com', linkedUsersCount: 1
        },
        users: state.users.map(function (u) { return Object.assign({}, u, { permissionCount: (u.permissions || []).length }); })
      });
    }

    if (pathname === '/api/settings/application') {
      if (method === 'POST' || method === 'PATCH' || method === 'PUT') {
        state.appSettings = Object.assign({}, state.appSettings, body || {});
        saveState(state);
      }
      return jsonResponse(state.appSettings);
    }

    if (pathname.indexOf('/api/users/') === 0) {
      var uEditId = pathname.split('/')[3];
      var uEdit = state.users.find(function (u) { return u.id === uEditId; });
      if (uEdit) {
        if (typeof body.active === 'boolean') uEdit.active = body.active;
        if (Array.isArray(body.permissions)) uEdit.permissions = body.permissions;
        if (body.displayName) uEdit.displayName = String(body.displayName);
        saveState(state);
        return jsonResponse({ ok: true, user: uEdit });
      }
      return jsonResponse({ error: 'المستخدم غير موجود.' }, 404);
    }

    if (pathname === '/api/users') {
      if (method === 'POST') {
        var newU = { id: newUuid(), username: String(body.username || 'staff'), displayName: String(body.displayName || 'موظف'), email: body.email || null, active: true, branchId: body.branchId || null, branchName: body.branchId ? state.branches[0].name : null, lastLoginAt: null, googleLinked: false, permissions: Array.isArray(body.permissions) ? body.permissions : ['dashboard.view'], grants: [] };
        state.users.unshift(newU);
        saveState(state);
        return jsonResponse(newU, 201);
      }
      return jsonResponse({ users: state.users, branches: state.branches, permissions: ALL_PERMISSIONS });
    }

    return jsonResponse({ ok: true, rows: [], items: [] });
  };

  // Rewrite root-relative anchor navigations under /nexus-erp-pos seamlessly
  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (!a) return;
    var href = a.getAttribute('href') || '';
    if (href.indexOf('/') === 0 && href.indexOf(BASE) !== 0 && href.indexOf('//') !== 0) {
      a.setAttribute('href', BASE + href);
    }
  }, true);
})();
