(function () {
  if (typeof window === 'undefined' || window.__NEXUS_DEMO_SANDBOX__) return;
  window.__NEXUS_DEMO_SANDBOX__ = true;

  var BASE = '/nexus-erp-pos';
  var STORAGE_KEY = 'nexus_pos_gh_demo_v1';

  var ALL_PERMISSIONS = [
    'system.admin','dashboard.view','sales.view','sales.create','sales.return','sales.discount','sales.import',
    'cash.view','cash.move','shifts.open','shifts.close',
    'products.view','products.create','products.edit','products.delete','products.import','pricing.manage',
    'inventory.view','inventory.receive','inventory.issue','inventory.adjust','inventory.count','inventory.settings',
    'transfers.view','transfers.create','transfers.approve','transfers.dispatch','transfers.receive',
    'purchases.view','purchases.create','purchases.approve','purchases.receive',
    'customers.view','customers.manage','suppliers.view','suppliers.manage',
    'accounting.view','accounting.post','accounting.manage','reports.view','reports.export',
    'hr.view','hr.manage','payroll.manage',
    'restaurant.tables','restaurant.orders','restaurant.kitchen','restaurant.delivery',
    'online.view','online.create','online.prepare','online.dispatch','online.deliver','online.return','online.couriers','online.finance','online.print','online.import',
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
  var SHIFT_ID = '55555555-5555-4555-8555-555555555555';
  var REG_ID = '66666666-6666-4666-8666-666666666666';

  function defaultState() {
    var today = new Date().toISOString().slice(0, 10);
    var days = [];
    for (var i = 6; i >= 0; i--) {
      var d = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
      days.push({ day: d, total: [14250, 18900, 16400, 22150, 19800, 26400, 31250][6 - i] });
    }
    return {
      loggedIn: true,
      backendUnlocked: true,
      actor: {
        id: ADMIN_ID,
        username: 'admin',
        displayName: 'مدير النظام (معاينة حية)',
        email: 'admin@nexus-pos.demo',
        branchId: null,
        permissions: ALL_PERMISSIONS
      },
      preferences: { theme: 'dark' },
      appSettings: {
        company: 'Nexus ERP POS',
        legalName: 'Nexus Enterprise Solutions',
        phone: '+20 100 000 0000',
        email: 'info@nexus-pos.demo',
        address: 'القاهرة — الفرع الرئيسي',
        receiptFooter: 'شكراً لتعاملكم مع Nexus POS',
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
        { id: BRANCH_MAIN, code: 'MAIN', name: 'الفرع الرئيسي — مدينة نصر' },
        { id: BRANCH_ZAMALEK, code: 'ZMLK', name: 'فرع الزمالك' }
      ],
      warehouses: [
        { id: WH_MAIN, branchId: BRANCH_MAIN, branch_id: BRANCH_MAIN, code: 'WH-MAIN', name: 'المخزن الرئيسي' },
        { id: WH_ZAMALEK, branchId: BRANCH_ZAMALEK, branch_id: BRANCH_ZAMALEK, code: 'WH-ZMLK', name: 'مخزن الزمالك' }
      ],
      units: [
        { id: UNIT_PCS, code: 'pcs', name: 'قطعة', dimension: 'COUNT', decimalPrecision: 0 },
        { id: UNIT_KG, code: 'kg', name: 'كيلوجرام', dimension: 'MASS', decimalPrecision: 3 }
      ],
      products: [
        { id: '77777777-7777-4777-8777-777777777701', sku: 'IPH-16-PRO', name: 'iPhone 16 Pro 256GB Titanium', categoryName: 'الهواتف الذكية', inventoryUnitId: UNIT_PCS, salesUnitId: UNIT_PCS, salesUnitCode: 'pcs', salesUnitName: 'قطعة', price: 62500, cost: 54000, taxRate: 14, hasPrice: true, stock: 14, minStock: 5, reorderLevel: 8, trackInventory: true, trackBatches: false, bundleEnabled: false, bundleComponents: [], barcodes: ['622100000101'], deviceDetails: { brand: 'Apple', condition: 'NEW' } },
        { id: '77777777-7777-4777-8777-777777777702', sku: 'AIRPODS-PRO2', name: 'AirPods Pro (2nd Gen) USB-C', categoryName: 'الإكسسوارات', inventoryUnitId: UNIT_PCS, salesUnitId: UNIT_PCS, salesUnitCode: 'pcs', salesUnitName: 'قطعة', price: 11800, cost: 9200, taxRate: 14, hasPrice: true, stock: 28, minStock: 10, reorderLevel: 15, trackInventory: true, trackBatches: false, bundleEnabled: false, bundleComponents: [], barcodes: ['622100000102'], deviceDetails: { brand: 'Apple', condition: 'NEW' } },
        { id: '77777777-7777-4777-8777-777777777703', sku: 'SAM-S24-U', name: 'Samsung Galaxy S24 Ultra 512GB', categoryName: 'الهواتف الذكية', inventoryUnitId: UNIT_PCS, salesUnitId: UNIT_PCS, salesUnitCode: 'pcs', salesUnitName: 'قطعة', price: 58900, cost: 50500, taxRate: 14, hasPrice: true, stock: 9, minStock: 4, reorderLevel: 6, trackInventory: true, trackBatches: false, bundleEnabled: false, bundleComponents: [], barcodes: ['622100000103'], deviceDetails: { brand: 'Samsung', condition: 'NEW' } },
        { id: '77777777-7777-4777-8777-777777777704', sku: 'ANK-GAN-65W', name: 'شاحن سريع Anker Prime 65W GaN', categoryName: 'الإكسسوارات', inventoryUnitId: UNIT_PCS, salesUnitId: UNIT_PCS, salesUnitCode: 'pcs', salesUnitName: 'قطعة', price: 2150, cost: 1450, taxRate: 14, hasPrice: true, stock: 3, minStock: 8, reorderLevel: 12, trackInventory: true, trackBatches: false, bundleEnabled: false, bundleComponents: [], barcodes: ['622100000104'], deviceDetails: { brand: 'Anker', condition: 'NEW' } },
        { id: '77777777-7777-4777-8777-777777777705', sku: 'CAFE-ESP-DBL', name: 'إسبريسو دبل شوت مختص', categoryName: 'المشروبات والمطعم', inventoryUnitId: UNIT_PCS, salesUnitId: UNIT_PCS, salesUnitCode: 'pcs', salesUnitName: 'قطعة', price: 95, cost: 28, taxRate: 14, hasPrice: true, stock: 120, minStock: 20, reorderLevel: 40, trackInventory: true, trackBatches: false, bundleEnabled: false, bundleComponents: [], barcodes: ['622100000105'], deviceDetails: {} },
        { id: '77777777-7777-4777-8777-777777777706', sku: 'REST-BURGER', name: 'وجبة برجر أنجوس مشوي بالجبنة', categoryName: 'المشروبات والمطعم', inventoryUnitId: UNIT_PCS, salesUnitId: UNIT_PCS, salesUnitCode: 'pcs', salesUnitName: 'قطعة', price: 285, cost: 135, taxRate: 14, hasPrice: true, stock: 65, minStock: 15, reorderLevel: 25, trackInventory: true, trackBatches: false, bundleEnabled: false, bundleComponents: [], barcodes: ['622100000106'], deviceDetails: {} }
      ],
      customers: [
        { id: '88888888-8888-4888-8888-888888888801', code: 'CUST-001', name: 'أحمد محمود الشناوي', phone: '+201012345678', email: 'ahmed@client.demo', credit_limit: 25000, active: true },
        { id: '88888888-8888-4888-8888-888888888802', code: 'CUST-002', name: 'سارة نبيل فوزي', phone: '+201123456789', email: 'sara@client.demo', credit_limit: 15000, active: true }
      ],
      tables: [
        { id: '99999999-9999-4999-8999-999999999901', branchId: BRANCH_MAIN, code: 'T-01', name: 'طاولة 1 — التراس', seats: 4, status: 'OCCUPIED' },
        { id: '99999999-9999-4999-8999-999999999902', branchId: BRANCH_MAIN, code: 'T-02', name: 'طاولة 2 — الصالة', seats: 2, status: 'AVAILABLE' },
        { id: '99999999-9999-4999-8999-999999999903', branchId: BRANCH_MAIN, code: 'T-03', name: 'طاولة 3 — VIP', seats: 6, status: 'AVAILABLE' }
      ],
      restaurantOrders: [
        {
          id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa01',
          branchId: BRANCH_MAIN,
          orderNumber: 'RST-1042',
          orderType: 'DINE_IN',
          status: 'PREPARING',
          total: 380,
          tableId: '99999999-9999-4999-8999-999999999901',
          tableName: 'طاولة 1 — التراس',
          customerId: null,
          saleId: null,
          saleNumber: null,
          createdAt: new Date(Date.now() - 18 * 60000).toISOString(),
          items: [
            { name: 'وجبة برجر أنجوس مشوي بالجبنة', quantity: 1, modifiers: [] },
            { name: 'إسبريسو دبل شوت مختص', quantity: 1, modifiers: [] }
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
          status: 'CONFIRMED',
          shipping_total: 75,
          subtotal: 11800,
          total: 13527,
          version: 1,
          created_at: new Date(Date.now() - 45 * 60000).toISOString(),
          items: [{ product_id: '77777777-7777-4777-8777-777777777702', product_name: 'AirPods Pro (2nd Gen) USB-C', quantity: 1, unit_price: 11800 }]
        }
      ],
      sales: [
        { id: 'cccccccc-cccc-4ccc-8ccc-cccccccccc01', saleNumber: 'INV-2026-0891', total: 13452, subtotal: 11800, taxTotal: 1652, status: 'COMPLETED', completedAt: new Date(Date.now() - 7200000).toISOString(), branchId: BRANCH_MAIN, paymentMethod: 'CARD' },
        { id: 'cccccccc-cccc-4ccc-8ccc-cccccccccc02', saleNumber: 'INV-2026-0892', total: 17798, subtotal: 15612, taxTotal: 2186, status: 'COMPLETED', completedAt: new Date(Date.now() - 3600000).toISOString(), branchId: BRANCH_MAIN, paymentMethod: 'CASH' }
      ],
      dailySales: days,
      notifications: [
        { id: 'dddddddd-dddd-4ddd-8ddd-dddddddddd01', severity: 'WARNING', title: 'تنبيه مخزون منخفض', body: 'شاحن Anker Prime 65W GaN وصل إلى 3 قطع (أقل من حد الأمان 8).', createdAt: new Date(Date.now() - 1800000).toISOString(), readAt: null },
        { id: 'dddddddd-dddd-4ddd-8ddd-dddddddddd02', severity: 'INFO', title: 'تم اجتياز الفحص الأمني الشامل', body: 'جميع ضوابط الأمان والجلسات وقاعدة البيانات مفعّلة بنجاح.', createdAt: new Date(Date.now() - 5400000).toISOString(), readAt: null }
      ],
      saleCounter: 893,
      today: today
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

  // Mock EventSource so /api/realtime/events does not fail on static GitHub Pages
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
      if (init && typeof init.body === 'string' && init.body) body = JSON.parse(init.body);
    } catch (e) {}

    var state = loadState();
    var openShift = {
      id: SHIFT_ID,
      cashRegisterId: REG_ID,
      status: 'OPEN',
      userId: ADMIN_ID,
      cashierName: state.actor.displayName,
      branchId: BRANCH_MAIN,
      branchName: state.branches[0].name,
      registerName: 'الخزينة الرئيسية #1',
      openedAt: new Date(Date.now() - 4 * 3600000).toISOString(),
      openingCash: 5000,
      expectedCash: 22798
    };

    if (pathname === '/api/license' || pathname === '/api/admin/license') {
      return jsonResponse({
        status: 'active',
        enforcement: 'off',
        deviceEnforcement: 'off',
        customerName: 'Nexus Enterprise Demo',
        edition: 'Enterprise Unlimited',
        maxBranches: 99,
        maxUsers: 999,
        expiresAt: null,
        isLifetime: true
      });
    }

    if (pathname === '/api/device/status') {
      return jsonResponse({ approved: true, status: 'active', enforcement: 'off', deviceName: 'GitHub Pages Browser Preview' });
    }

    if (pathname === '/api/system/status') {
      return jsonResponse({ enabled: false, message: 'الموقع يعمل بشكل طبيعي.' });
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

    if (!state.loggedIn && pathname !== '/api/assistant' && pathname.indexOf('/api/public/') !== 0 && pathname.indexOf('/api/customer/auth') !== 0) {
      return jsonResponse({ error: 'Authentication required.' }, 401);
    }

    if (pathname === '/api/me') {
      return jsonResponse({ actor: state.actor });
    }

    if (pathname === '/api/preferences') {
      if (method === 'PATCH' || method === 'POST') {
        state.preferences = Object.assign({}, state.preferences, body || {});
        saveState(state);
      }
      return jsonResponse(state.preferences || { theme: 'dark' });
    }

    if (pathname === '/api/account/avatar') {
      return new Response(null, { status: 204 });
    }

    if (pathname === '/api/account') {
      if (method === 'PATCH') {
        if (body.displayName) state.actor.displayName = String(body.displayName);
        if (body.email) state.actor.email = String(body.email);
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
          deviceFingerprint: 'DEMO-GHPAGES-PREVIEW',
          deviceName: 'متصفح المعاينة التفاعلية',
          browser: 'Web Browser',
          os: 'GitHub Pages Sandbox',
          ipAddress: '127.0.0.1',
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
      return jsonResponse({
        actor: state.actor,
        catalogLoaded: true,
        selectedBranchId: parsed.searchParams.get('branchId') || BRANCH_MAIN,
        customers: state.customers,
        coupons: [],
        appSettings: state.appSettings,
        preferences: state.preferences,
        branches: state.branches,
        warehouses: state.warehouses,
        units: state.units,
        products: state.products,
        openShift: openShift,
        anyOpenShift: openShift,
        tables: state.tables
      });
    }

    if (pathname === '/api/dashboard') {
      var todayTotal = state.dailySales[state.dailySales.length - 1].total;
      var weekTotal = state.dailySales.reduce(function (acc, d) { return acc + Number(d.total || 0); }, 0);
      var invValue = state.products.reduce(function (acc, p) { return acc + Number(p.stock || 0) * Number(p.cost || 0); }, 0);
      var lowRows = state.products.filter(function (p) { return p.stock <= p.minStock; }).map(function (p) {
        return { id: p.id, sku: p.sku, name: p.name, minStock: p.minStock, available: p.stock };
      });
      return jsonResponse({
        sales: {
          total: weekTotal + 184500,
          today: todayTotal,
          grossTotal: weekTotal + 184500,
          netTotal: weekTotal + 181300,
          netToday: todayTotal,
          returnsTotal: 3200,
          returnsToday: 0
        },
        inventory: { value: invValue },
        daily: state.dailySales,
        branches: [
          { id: BRANCH_MAIN, name: state.branches[0].name, total: 248900, invoices: 42, today: Math.round(todayTotal * 0.72) },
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

    if (pathname === '/api/shifts/active') {
      return jsonResponse({
        shifts: [{
          id: openShift.id,
          userId: ADMIN_ID,
          cashierName: state.actor.displayName,
          branchId: BRANCH_MAIN,
          branchName: state.branches[0].name,
          registerName: openShift.registerName,
          openedAt: openShift.openedAt
        }]
      });
    }

    if (pathname === '/api/shifts') {
      return jsonResponse({
        shifts: [Object.assign({}, openShift, { hasReport: false })],
        registers: [{ id: REG_ID, branchId: BRANCH_MAIN, code: 'REG-1', name: 'الخزينة الرئيسية #1' }],
        branches: state.branches
      });
    }

    if (pathname === '/api/sales' || pathname === '/api/checkout') {
      if (method === 'POST') {
        var salePayload = body.sale || body;
        var items = Array.isArray(salePayload.items) ? salePayload.items : [];
        var subtotal = 0;
        items.forEach(function (it) {
          var prod = state.products.find(function (p) { return p.id === it.productId; });
          var qty = Number(it.quantity || 1);
          if (prod) {
            subtotal += prod.price * qty - Number(it.discount || 0);
            prod.stock = Math.max(0, Number(prod.stock || 0) - qty);
          }
        });
        var taxTotal = Math.round(subtotal * 0.14 * 100) / 100;
        var total = Math.round((subtotal + taxTotal + Number(salePayload.tipTotal || 0)) * 100) / 100;
        var saleNum = 'INV-2026-0' + (state.saleCounter++);
        var createdSale = {
          id: 'cccccccc-cccc-4ccc-8ccc-' + String(Date.now()).slice(-12).padStart(12, '0'),
          saleNumber: saleNum,
          subtotal: subtotal,
          discountTotal: 0,
          taxTotal: taxTotal,
          total: total,
          status: 'COMPLETED',
          completedAt: new Date().toISOString(),
          branchId: BRANCH_MAIN
        };
        state.sales.unshift(createdSale);
        state.dailySales[state.dailySales.length - 1].total += total;
        saveState(state);
        if (pathname === '/api/checkout') {
          return jsonResponse({ sale: createdSale, wallet: { id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeee01', status: 'PENDING' } }, 201);
        }
        return jsonResponse(createdSale, 201);
      }
      return jsonResponse({ sales: state.sales });
    }

    if (pathname === '/api/products') {
      if (method === 'POST' || method === 'PATCH') {
        var newProd = {
          id: body.id || ('77777777-7777-4777-8777-' + String(Date.now()).slice(-12)),
          sku: body.sku || ('SKU-' + Date.now()),
          name: body.name || 'صنف جديد',
          categoryName: 'المنتجات',
          inventoryUnitId: UNIT_PCS,
          salesUnitId: UNIT_PCS,
          salesUnitCode: 'pcs',
          salesUnitName: 'قطعة',
          price: Number(body.price || 100),
          cost: Number(body.cost || 60),
          taxRate: Number(body.taxRate ?? 14),
          hasPrice: true,
          stock: Number(body.stock ?? 10),
          minStock: Number(body.minStock ?? 2),
          reorderLevel: Number(body.reorderLevel ?? 5),
          trackInventory: true,
          trackBatches: false,
          bundleEnabled: false,
          bundleComponents: [],
          barcodes: body.barcode ? [String(body.barcode)] : [],
          deviceDetails: body.deviceDetails || {}
        };
        var idx = state.products.findIndex(function (p) { return p.id === newProd.id; });
        if (idx >= 0) state.products[idx] = Object.assign({}, state.products[idx], newProd);
        else state.products.unshift(newProd);
        saveState(state);
        return jsonResponse(newProd, method === 'POST' ? 201 : 200);
      }
      return jsonResponse({
        products: state.products,
        units: state.units,
        categories: [
          { id: 'cat-1', name: 'الهواتف الذكية' },
          { id: 'cat-2', name: 'الإكسسوارات' },
          { id: 'cat-3', name: 'المشروبات والمطعم' }
        ],
        suppliers: [{ id: 'sup-1', name: 'المورد المعتمد للتجارة' }],
        conversions: []
      });
    }

    if (pathname === '/api/inventory/balances') {
      return jsonResponse({
        balances: state.products.map(function (p) {
          return { id: p.id, sku: p.sku, name: p.name, minStock: p.minStock, reorderLevel: p.reorderLevel, available: p.stock };
        })
      });
    }

    if (pathname === '/api/inventory/workspace') {
      var invVal = state.products.reduce(function (s, p) { return s + p.stock * p.cost; }, 0);
      var lowCnt = state.products.filter(function (p) { return p.stock <= p.minStock; }).length;
      return jsonResponse({
        warehouseId: WH_MAIN,
        warehouses: state.warehouses,
        summary: { value: invVal, low: lowCnt },
        balances: state.products.map(function (p) {
          return {
            id: p.id, sku: p.sku, name: p.name, quantity: p.stock, reserved_quantity: 0,
            available: p.stock, unit_name: 'قطعة', min_stock: p.minStock, reorder_level: p.reorderLevel,
            average_cost: p.cost, track_batches: false, identified: false
          };
        }),
        batches: [],
        movements: [],
        total: state.products.length,
        page: 1,
        pageSize: 50
      });
    }

    if (pathname === '/api/inventory/movements') {
      return jsonResponse({ movements: [] });
    }

    if (pathname === '/api/restaurant/orders') {
      if (method === 'POST') {
        var rOrder = {
          id: 'aaaaaaaa-aaaa-4aaa-8aaa-' + String(Date.now()).slice(-12),
          branchId: BRANCH_MAIN,
          orderNumber: 'RST-' + (1043 + state.restaurantOrders.length),
          orderType: body.orderType || 'TAKEAWAY',
          status: 'NEW',
          total: 285,
          tableId: body.tableId || null,
          tableName: body.tableId ? 'طاولة 2 — الصالة' : null,
          customerId: null,
          saleId: null,
          saleNumber: null,
          createdAt: new Date().toISOString(),
          items: (body.items || []).map(function (it) {
            var pr = state.products.find(function (p) { return p.id === it.productId; });
            return { name: pr ? pr.name : 'صنف مطعم', quantity: Number(it.quantity || 1), modifiers: [] };
          })
        };
        state.restaurantOrders.unshift(rOrder);
        saveState(state);
        return jsonResponse({ id: rOrder.id, orderNumber: rOrder.orderNumber }, 201);
      }
      return jsonResponse({ orders: state.restaurantOrders });
    }

    if (pathname.indexOf('/api/restaurant/orders/') === 0 && pathname.endsWith('/status')) {
      var parts = pathname.split('/');
      var oid = parts[4];
      var foundOrder = state.restaurantOrders.find(function (o) { return o.id === oid; });
      if (foundOrder && body.status) {
        foundOrder.status = body.status;
        saveState(state);
      }
      return jsonResponse({ id: oid, status: body.status || 'COMPLETED' });
    }

    if (pathname === '/api/restaurant/modifiers') {
      return jsonResponse({ modifiers: [] });
    }

    if (pathname === '/api/online') {
      return jsonResponse({
        orders: state.onlineOrders,
        total: state.onlineOrders.length,
        page: 1,
        pageSize: 50,
        couriers: [{ id: 'cour-1', name: 'كابتن كريم عادل', phone: '+201011122233', branch_id: BRANCH_MAIN, active: true, balance: 13527 }],
        summary: [{ status: 'CONFIRMED', count: state.onlineOrders.length }],
        products: state.products.map(function (p) { return { id: p.id, sku: p.sku, name: p.name, unit_name: 'قطعة' }; }),
        warehouses: state.warehouses,
        branches: state.branches,
        transactions: []
      });
    }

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
            lowStockCount: state.products.filter(function (p) { return p.stock <= p.minStock; }).length,
            totalProductsCount: state.products.length,
            openShiftsCount: 1,
            openTicketsCount: 1
          } : null,
          categories: ['GENERAL', 'TECHNICAL', 'ACCESS', 'SALES', 'INVENTORY', 'CUSTOMER', 'OTHER'],
          priorities: ['NORMAL', 'IMPORTANT', 'URGENT', 'CRITICAL']
        });
      }
      var msg = String((body && body.message) || '').trim();
      var replyText = !state.loggedIn
        ? '🔒 **تنبيه أمني:** يرجى تسجيل الدخول أولاً لعرض تقارير المبيعات والمخزون والورديات.'
        : 'أهلاً بك يا ' + state.actor.displayName + '! 🤖✨\n\n' +
          '• 💰 **مبيعات اليوم في المعاينة:** **' + todayAmt.toLocaleString('en-US') + ' ج.م**\n' +
          '• 📦 **الأصناف المسجلة:** **' + state.products.length + ' أصناف** (منها صنف واحد تحت حد الأمان)\n' +
          '• 💼 **الورديات المفتوحة:** **وردية واحدة نشطة** على الخزينة الرئيسية\n\n' +
          (msg ? 'تم استلام سؤالك: *"' + msg.slice(0, 120) + '"* — هذه نسخة معاينة تفاعلية تعمل مباشرة على GitHub Pages.' : '');
      return jsonResponse({
        reply: replyText,
        suggestedActions: ['📊 تقرير مبيعات اليوم', '📦 فحص النواقص في المخزون', '💼 الورديات المفتوحة']
      });
    }

    if (pathname === '/api/admin/access') {
      return jsonResponse({ enabled: false, unlocked: true, sessionDurationMinutes: 30 });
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
          name: 'gerges_pos (GitHub Pages Sandbox)',
          version: 'PostgreSQL 16.4 (Simulated Preview)',
          size: '42 MB',
          encoding: 'UTF8',
          checkedAt: new Date().toISOString()
        },
        counts: {
          users: '4',
          branches: String(state.branches.length),
          products: String(state.products.length),
          sales: String(state.sales.length + 59),
          auditLogs: '128',
          notifications: String(state.notifications.filter(function (n) { return !n.readAt; }).length)
        },
        maintenance: { enabled: false, message: 'الموقع تحت الصيانة مؤقتًا.' },
        activity: [
          { action: 'SECURITY_AUDIT_VERIFIED', entityType: 'system', username: 'admin', createdAt: new Date().toISOString() },
          { action: 'LOGIN_SUCCEEDED', entityType: 'user', username: 'admin', createdAt: new Date(Date.now() - 600000).toISOString() },
          { action: 'SALE_COMPLETED', entityType: 'sale', username: 'admin', createdAt: new Date(Date.now() - 3600000).toISOString() }
        ],
        applicationSettings: state.appSettings,
        googleAuth: {
          configured: true, frontendConfigured: true, backendConfigured: true,
          idsMatch: true, clientIdPreview: 'nexus-demo…apps.googleusercontent.com', linkedUsersCount: 2
        },
        users: [
          { id: ADMIN_ID, username: 'admin', displayName: state.actor.displayName, email: state.actor.email, active: true, lastLoginAt: new Date().toISOString(), branchName: null, googleLinked: true, permissionCount: ALL_PERMISSIONS.length, grants: [] },
          { id: 'u-cashier', username: 'cashier_nasr', displayName: 'كاشير مدينة نصر', email: 'cashier@nexus-pos.demo', active: true, lastLoginAt: new Date(Date.now() - 7200000).toISOString(), branchName: state.branches[0].name, googleLinked: false, permissionCount: 8, grants: [] }
        ]
      });
    }

    if (pathname === '/api/admin/devices') {
      return jsonResponse({
        enforcement: 'off',
        devices: [
          { id: 'dev-1', device_fingerprint: 'DEMO-GHPAGES-PREVIEW', device_name: 'متصفح المعاينة التفاعلية (GitHub Pages)', status: 'active', duration_days: 0, activated_at: new Date().toISOString(), expires_at: null, last_seen_at: new Date().toISOString(), last_user_username: 'admin', last_user_display_name: state.actor.displayName, last_user_role: 'مدير النظام' }
        ]
      });
    }

    if (pathname === '/api/settings/application') {
      if (method === 'POST' || method === 'PATCH' || method === 'PUT') {
        state.appSettings = Object.assign({}, state.appSettings, body || {});
        saveState(state);
      }
      return jsonResponse(state.appSettings);
    }

    if (pathname === '/api/users') {
      return jsonResponse({
        users: [
          { id: ADMIN_ID, username: 'admin', displayName: state.actor.displayName, email: state.actor.email, active: true, branchId: null, branchName: 'كل الفروع', permissions: ALL_PERMISSIONS }
        ],
        branches: state.branches,
        permissions: ALL_PERMISSIONS
      });
    }

    if (pathname === '/api/support') {
      return jsonResponse({
        tickets: [
          { id: 'tkt-1', ticketNumber: '1', reference: 'SR-000001', subject: 'طلب تفعيل طابعة الفواتير الحرارية بفرع الزمالك', category: 'TECHNICAL', priority: 'IMPORTANT', status: 'OPEN', branchName: state.branches[1].name, creatorName: 'كاشير الزمالك', createdAt: new Date(Date.now() - 7200000).toISOString(), dueAt: new Date(Date.now() + 14400000).toISOString() }
        ],
        agents: [{ id: ADMIN_ID, displayName: state.actor.displayName }],
        branches: state.branches,
        actorId: ADMIN_ID
      });
    }

    if (pathname === '/api/transfers') {
      return jsonResponse({
        transfers: [],
        sources: state.warehouses.map(function (w) { return { id: w.id, name: w.name, branchName: state.branches[0].name, isDistributionCenter: w.id === WH_MAIN }; }),
        destinations: state.warehouses.map(function (w) { return { id: w.id, name: w.name, branchName: state.branches[1].name }; }),
        products: state.products.map(function (p) { return { id: p.id, name: p.name, sku: p.sku, unitId: UNIT_PCS, unitName: 'قطعة' }; }),
        balances: state.products.map(function (p) { return { warehouseId: WH_MAIN, productId: p.id, available: p.stock }; }),
        canCreate: true,
        actorBranchId: null
      });
    }

    if (pathname === '/api/purchases/orders') {
      return jsonResponse({ orders: [], suppliers: [{ id: 'sup-1', name: 'المورد المعتمد للتجارة' }], branches: state.branches, warehouses: state.warehouses, products: state.products, units: state.units });
    }

    if (pathname === '/api/finance/summary' || pathname === '/api/finance/statements') {
      return jsonResponse({
        revenue: 333150, cogs: 214800, grossProfit: 118350, expenses: 24500, netIncome: 93850,
        cashBalance: 142798, receivables: 18400, payables: 31200,
        rows: [
          { code: '4000', name: 'إيرادات المبيعات', debit: 0, credit: 333150, balance: 333150 },
          { code: '5000', name: 'تكلفة البضاعة المباعة', debit: 214800, credit: 0, balance: 214800 },
          { code: '1010', name: 'النقدية بالخزينة والبنوك', debit: 142798, credit: 0, balance: 142798 }
        ]
      });
    }

    if (pathname.indexOf('/api/reports/') === 0) {
      return jsonResponse({
        rows: state.sales.map(function (s) {
          return { sale_number: s.saleNumber, completed_at: s.completedAt, branch: state.branches[0].name, subtotal: s.subtotal, tax_total: s.taxTotal, total: s.total };
        }),
        summary: { total: 333150, count: state.sales.length }
      });
    }

    if (pathname.indexOf('/api/resources/') === 0) {
      var resName = pathname.split('/')[3];
      var rows = resName === 'customers' ? state.customers : resName === 'branches' ? state.branches : resName === 'warehouses' ? state.warehouses : [];
      return jsonResponse({
        resource: resName,
        title: { ar: resName, en: resName },
        fields: [
          { key: 'code', ar: 'الكود', en: 'Code', type: 'text' },
          { key: 'name', ar: 'الاسم', en: 'Name', type: 'text' }
        ],
        rows: rows,
        total: rows.length,
        canWrite: true
      });
    }

    if (pathname === '/api/public/reviews') {
      return jsonResponse({
        reviews: [
          { id: 'rev-1', rating: 5, comment: 'تجربة شراء ممتازة وسرعة في إصدار الفاتورة والضمان.', customer_name: 'أحمد م.', branch_name: state.branches[0].name, created_at: new Date().toISOString() }
        ]
      });
    }

    if (pathname === '/api/public/reservations') {
      if (method === 'POST') return jsonResponse({ id: 'res-demo-1', trackingToken: 'demo', status: 'PENDING' }, 201);
      return jsonResponse({ branches: state.branches });
    }

    return jsonResponse({ ok: true, rows: [], items: [] });
  };

  // Rewrite root-relative anchor navigations (/backend, /login, /book, etc.) under /nexus-erp-pos
  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (!a) return;
    var href = a.getAttribute('href') || '';
    if (href.indexOf('/') === 0 && href.indexOf(BASE) !== 0 && href.indexOf('//') !== 0) {
      a.setAttribute('href', BASE + href);
    }
  }, true);

  // Add a sleek floating Demo Switcher pill so the user can test Login, POS, Backend, Customer Portal, or Reset anytime
  window.addEventListener('DOMContentLoaded', function () {
    if (document.getElementById('nexus-ghpages-demo-bar')) return;
    var bar = document.createElement('div');
    bar.id = 'nexus-ghpages-demo-bar';
    bar.setAttribute('dir', 'rtl');
    bar.style.cssText = 'position:fixed;bottom:14px;left:14px;z-index:99999;display:flex;align-items:center;gap:6px;flex-wrap:wrap;padding:7px 12px;border-radius:999px;background:rgba(10,16,30,0.88);backdrop-filter:blur(12px);border:1px solid rgba(56,189,248,0.35);color:#e2e8f0;font-family:var(--font-cairo),system-ui,sans-serif;font-size:12px;box-shadow:0 10px 28px rgba(0,0,0,0.45);';
    function btnStyle(accent) {
      return 'cursor:pointer;border:1px solid ' + (accent ? 'rgba(56,189,248,0.5)' : 'rgba(148,163,184,0.28)') + ';background:' + (accent ? 'rgba(14,165,233,0.2)' : 'rgba(30,41,59,0.75)') + ';color:#f8fafc;padding:3px 9px;border-radius:999px;font-size:11.5px;font-family:inherit;text-decoration:none;';
    }
    var st = loadState();
    bar.innerHTML =
      '<span style="display:inline-flex;align-items:center;gap:5px;font-weight:700;color:#38bdf8;">● معاينة GitHub التفاعلية</span>' +
      '<a href="' + BASE + '/" style="' + btnStyle(true) + '">نقطة البيع والتحكم</a>' +
      '<a href="' + BASE + '/?tab=pos-new" style="' + btnStyle(false) + '">شاشة الكاشير</a>' +
      '<a href="' + BASE + '/backend/" style="' + btnStyle(false) + '">لوحة الباك إند</a>' +
      '<a href="' + BASE + '/book/" style="' + btnStyle(false) + '">حجز الطاولات</a>' +
      '<button type="button" id="nexus-demo-toggle-auth" style="' + btnStyle(false) + '">' + (st.loggedIn ? 'تجربة شاشة الدخول' : 'دخول فوري كمسؤول') + '</button>' +
      '<button type="button" id="nexus-demo-close-bar" aria-label="إخفاء" style="cursor:pointer;border:none;background:transparent;color:#94a3b8;font-size:14px;padding:0 4px;">✕</button>';
    document.body.appendChild(bar);
    var toggleBtn = document.getElementById('nexus-demo-toggle-auth');
    if (toggleBtn) {
      toggleBtn.addEventListener('click', function () {
        var cur = loadState();
        cur.loggedIn = !cur.loggedIn;
        saveState(cur);
        window.location.href = BASE + '/';
      });
    }
    var closeBtn = document.getElementById('nexus-demo-close-bar');
    if (closeBtn) closeBtn.addEventListener('click', function () { bar.remove(); });
  });
})();
