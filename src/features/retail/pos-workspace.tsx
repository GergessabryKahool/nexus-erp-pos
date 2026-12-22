'use client';

import { useEffect, useState, useRef, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { calculateTicket, repriceCart } from "@/lib/domain/ticket";
import { requestId } from "@/lib/client-request-id";
import { saveCheckout, registerCheckoutWallet, type CheckoutRequest, type WalletRecovery } from '@/lib/client/checkout';
import { snapshotCheckoutAttempt } from '@/lib/client/checkout-attempt';
import { createCheckoutAttemptStore } from '@/lib/client/checkout-attempt-store';
import { useDialogAccessibility } from '@/lib/client/use-dialog-accessibility';
import { cartQuantityRules, clampCartQuantity } from '@/lib/client/cart-quantity';
import { deviceIdentifiers } from '@/lib/domain/device-details';
import { Boxes, CheckCircle2, ChevronLeft, Package, ReceiptText, ScanLine, Search, Settings as SettingsIcon, ShieldCheck, ShoppingCart, SlidersHorizontal, Tags, Trash2, X, Plus, Minus, Clock3, Gift, Apple, Sparkles, CheckCircle, UserRoundCheck, Layers3, Camera, Scale, Smartphone, Info } from "lucide-react";
import { parseWeightBarcode, readWeightFromSerialScale } from '@/lib/client/scale-integration';
import { DEFAULT_MERCHANT_PHONE } from '@/lib/wallet-constants';
import { type LastSaleToastData } from '@/components/last-sale-toast';
import type { Lang, Product, Settings, ServerBootstrap, CartItem } from '@/features/retail/models';
import { uomsFor, money, unitPrice, defaultUOMs } from '@/features/retail/utilities';
import { MobileBarcodeScanner, ServerInvoice } from '@/features/retail/workspace-loaders';

// Keep interrupted attempts when the cashier leaves and reopens POS within this app session.
// Wallet details and invoice notes are deliberately not written to browser storage.
const checkoutAttemptStore = createCheckoutAttemptStore();
let checkoutUnloadWarningActive = false;
const preventLosingCheckout = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };

checkoutAttemptStore.subscribe(() => {
    if (checkoutAttemptStore.hasPending() && !checkoutUnloadWarningActive) {
        window.addEventListener('beforeunload', preventLosingCheckout);
        checkoutUnloadWarningActive = true;
    } else if (!checkoutAttemptStore.hasPending() && checkoutUnloadWarningActive) {
        window.removeEventListener('beforeunload', preventLosingCheckout);
        checkoutUnloadWarningActive = false;
    }
});

export function POSPage({ lang, products: sourceProducts, onDone, settings, serverBootstrap, branchId }: {
    lang: Lang;
    products: Product[];
    onDone: (invoice: LastSaleToastData) => void;
    settings: Settings;
    serverBootstrap?: ServerBootstrap | null;
    branchId?: string;
}) {
    const [search, setSearch] = useState('');
    const [cart, setCart] = useState<CartItem[]>([]);
    const [customer, setCustomer] = useState('');
    const [pay, setPay] = useState('cash');
    const [discount, setDiscount] = useState(0);
    const [note, setNote] = useState('');
    const [held, setHeld] = useState<CartItem[][]>([]);
    const [category, setCategory] = useState('all');
    const [cashReceived, setCashReceived] = useState(0);
    const [splitCash, setSplitCash] = useState(0);
    const [splitCard, setSplitCard] = useState(0);
    const [paymentRef, setPaymentRef] = useState('');
    const [tip, setTip] = useState(0);
    const [channel, setChannel] = useState<'POS' | 'ONLINE'>('POS');
    const [externalPlatform, setExternalPlatform] = useState('');
    const [externalOrderReference, setExternalOrderReference] = useState('');
    const [operationBusy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [showCameraScanner, setShowCameraScanner] = useState(false);
    const [scaleReading, setScaleReading] = useState(false);
    const [walletSenderPhone, setWalletSenderPhone] = useState('');
    const [walletNotice, setWalletNotice] = useState('');
    const [walletConfirmed, setWalletConfirmed] = useState(false);
    const [walletRecovery, setWalletRecovery] = useState<WalletRecovery | null>(null);
    const checkoutInFlight = useRef(false);
    const canConfirmWallet = Boolean(serverBootstrap?.actor.permissions.some(permission => ['system.admin', 'accounting.reconcile', 'online.finance'].includes(permission)));
    const [receiptSaleId, setReceiptSaleId] = useState('');
    const [selectedDeviceProduct, setSelectedDeviceProduct] = useState<(Omit<Product, "id"> & {
        id: string;
    }) | null>(null);
    const [phoneFilter, setPhoneFilter] = useState<'all' | 'new' | 'used' | 'apple' | 'samsung' | 'accessories'>('all');
    const cashierId = serverBootstrap?.actor.id || '';
    const checkoutState = useSyncExternalStore(checkoutAttemptStore.subscribe, () => checkoutAttemptStore.get(cashierId), () => null);
    const checkoutAttempt = checkoutState?.attempt || null;
    const busy = operationBusy || Boolean(checkoutState?.submitting);
    const checkoutLocked = busy || Boolean(checkoutAttempt);
    const deviceDialogRef = useDialogAccessibility(Boolean(selectedDeviceProduct), () => setSelectedDeviceProduct(null));
    const isCheckoutLocked = () => checkoutInFlight.current || Boolean(checkoutAttemptStore.get(cashierId));
    const [customerCatalog, setCustomerCatalog] = useState<ServerBootstrap | null>(null);
    const [couponId, setCouponId] = useState('');
    const [pricingBusy, setPricingBusy] = useState(false);
    const [pricingError, setPricingError] = useState('');
    const [pricingRetry, setPricingRetry] = useState(0);
    const baseCatalog = customerCatalog || serverBootstrap;
    // Search beyond the initial page using the regular branch/customer pricing
    // pipeline. Only retain earlier hits that are still needed by the cart.
    const [extra,setExtra] = useState<{source:ServerBootstrap;term:string;rows:ServerBootstrap['products']}>();
    const currentExtra = extra?.source === baseCatalog ? extra : undefined;
    const catalog = baseCatalog && currentExtra
        ? {...baseCatalog,products:Array.from(new Map([...baseCatalog.products,...currentExtra.rows].map(p=>[p.id,p])).values())}
        : baseCatalog;
    useEffect(()=>{
        const term=search.trim();
        if(!baseCatalog || baseCatalog.products.length<500 || !term || pricingBusy || pricingError || isCheckoutLocked())return;
        const controller=new AbortController();
        const timer=setTimeout(async()=>{
            const params=new URLSearchParams({branchId:baseCatalog.selectedBranchId || '',productSearch:term});
            if(customer)params.set('customerId',customer);
            try {
                const response=await fetch('/api/bootstrap?'+params,{cache:'no-store',signal:controller.signal});
                const data=await response.json();
                if(!response.ok)throw new Error(data.error||'Product search failed.');
                if(controller.signal.aborted||isCheckoutLocked())return;
                const retained=currentExtra?.rows.filter(p=>cart.some(line=>line.sku===p.sku))||[];
                setExtra({source:baseCatalog,term,rows:[...retained,...data.products]});
            }catch(cause){if(!controller.signal.aborted)setError(cause instanceof Error?cause.message:'Product search failed.');}
        },200);
        return ()=>{clearTimeout(timer);controller.abort();};
    },[search,baseCatalog,customer,pricingBusy,pricingError]);
    const saleBranch = serverBootstrap?.branches.find(item => item.id === (branchId || serverBootstrap.selectedBranchId));
    const saleWarehouse = serverBootstrap?.warehouses.find(item => item.branchId === saleBranch?.id);
    // Keep request URLs bounded, including when a held cart spans several
    // catalog pages. The server recalculates prices for the selected customer.
    const loadCartPricing = async (items: CartItem[], signal?: AbortSignal) => {
        const ids = [...new Set(items.map(line=>String(line.id)))];
        const params = new URLSearchParams({branchId:serverBootstrap?.selectedBranchId || ''});
        if(customer)params.set('customerId',customer);
        const products = new Map<string,ServerBootstrap['products'][number]>();
        let data:ServerBootstrap;
        let i=0;
        do {
            if(ids.length)params.set('cartProductIds',ids.slice(i,i+100).join(','));
            const response=await fetch('/api/bootstrap?'+params,{cache:'no-store',signal});
            const result=await response.json();
            if(!response.ok)throw new Error(result.error||'Pricing failed');
            data=result;
            for(const row of data.products)products.set(row.id,row);
            i+=100;
        } while(i<ids.length);
        return {...data,products:Array.from(products.values())};
    };
    const branchPending = Boolean(branchId && branchId !== serverBootstrap?.selectedBranchId);
    useEffect(() => {
        if (isCheckoutLocked()) return;
        let alive = true;
        setCouponId('');
        setPricingError('');
        setCustomerCatalog(null);
        const apply = (data: ServerBootstrap) => { if (!alive || isCheckoutLocked())
            return; setCustomerCatalog(data===serverBootstrap ? null : data); setCart(current => { try {
            return repriceCart(current, data.products);
        }
        catch {
            return current;
        } }); };
        const missing = cart.some(item=>!serverBootstrap?.products.some(row=>row.sku===item.sku));
        if (!customer && !missing) {
            if (serverBootstrap)
                apply(serverBootstrap);
            setPricingBusy(false);
            return;
        }
        const controller = new AbortController();
        setPricingBusy(true);
        loadCartPricing(cart,controller.signal).then(apply).catch(cause => { if (alive && !(cause instanceof DOMException && cause.name === 'AbortError'))
            setPricingError(cause.message); }).finally(() => { if (alive)
            setPricingBusy(false); });
        return () => { alive = false; controller.abort(); };
    }, [customer, serverBootstrap, pricingRetry, checkoutAttempt]);
    const serverProductMap = new Map((catalog?.products || []).map(product => [product.sku, product]));
    const quantityRules = (item: Pick<CartItem, 'sku' | 'bundleEnabled' | 'bundleRequiresDeviceScan' | 'deviceDetails'>) => {
        const product = serverProductMap.get(item.sku);
        const precision = catalog?.units.find(unit => unit.id === product?.salesUnitId)?.decimalPrecision;
        return cartQuantityRules(precision, Boolean(item.bundleEnabled), Boolean(item.bundleRequiresDeviceScan || deviceIdentifiers(item.deviceDetails || {}).length));
    };
    const acceptsKilogramWeight = (item: Pick<CartItem, 'sku'>) => serverProductMap.get(item.sku)?.salesUnitCode === 'kg';
    const weightUnitGuidance = lang === 'ar'
        ? 'قراءة الوزن التلقائية متاحة للأصناف التي تُباع بالكيلوجرام فقط. أدخل الكمية يدويًا بوحدة البيع المحددة للصنف.'
        : 'Automatic weight entry is available only for products sold in kilograms. Enter the quantity manually in the product’s configured sales unit.';
    const catalogError = branchPending ? (lang === 'ar' ? 'جارٍ تحديث بيانات الفرع المختار…' : 'Loading the selected branch…') : !saleBranch || !saleWarehouse ? (lang === 'ar' ? 'الفرع المختار ليس له مخزن نشط متاح للبيع.' : 'The selected branch has no active warehouse available for checkout.') : pricingError || (cart.some(item => !serverProductMap.get(item.sku)?.hasPrice) ? (lang === 'ar' ? 'يوجد صنف غير متاح في السلة. احذفه أو أعد تحميل الأسعار.' : 'A cart item is unavailable. Remove it or reload prices.') : '');
    const cashierProducts: (Omit<Product, "id"> & {
        id: string;
    })[] = (catalog?.products || []).filter(product => product.hasPrice).map((product, index) => ({ id: product.id, sku: product.sku, ar: product.name, en: product.name, category: product.categoryName || (lang === 'ar' ? 'المنتجات' : 'Products'), branch: saleBranch?.name || '', price: Number(product.price), cost: 0, stock: Number(product.stock), min: 0, barcode: product.barcodes?.join(' ') || product.sku, taxRate: Number(product.taxRate), serverUnitName: product.salesUnitName, bundleEnabled: product.bundleEnabled, bundleRequiresDeviceScan: Boolean(product.bundleComponents?.some(component => component.requiresDeviceScan)), bundleComponents: product.bundleComponents, deviceDetails: product.deviceDetails }));
    const products = cashierProducts;
    const cats = Array.from(new Set(products.map(p => p.category)));
    const filtered = products.filter(p => {
        if (category !== 'all' && p.category !== category)
            return false;
        if (channel === 'ONLINE' && p.bundleEnabled)
            return false;
        if (phoneFilter === 'new' && p.deviceDetails?.condition !== 'NEW')
            return false;
        if (phoneFilter === 'used' && p.deviceDetails?.condition !== 'USED')
            return false;
        if (phoneFilter === 'apple' && !`${p.ar} ${p.en} ${p.deviceDetails?.brand || ''}`.toLowerCase().includes('apple') && !`${p.ar} ${p.en}`.toLowerCase().includes('iphone'))
            return false;
        if (phoneFilter === 'samsung' && !`${p.ar} ${p.en} ${p.deviceDetails?.brand || ''}`.toLowerCase().includes('samsung') && !`${p.ar} ${p.en}`.toLowerCase().includes('galaxy'))
            return false;
        if (phoneFilter === 'accessories' && p.category !== 'إكسسوارات')
            return false;
        if (!search)
            return true;
        const term = search.toLowerCase();
        const haystack = `${p.ar} ${p.en} ${p.sku} ${p.barcode || ''} ${p.deviceDetails?.serial || ''} ${p.deviceDetails?.imei1 || ''} ${p.deviceDetails?.imei2 || ''} ${p.deviceDetails?.brand || ''} ${p.deviceDetails?.model || ''} ${p.deviceDetails?.storageGb ? p.deviceDetails.storageGb + 'gb' : ''} ${p.deviceDetails?.color || ''} ${p.deviceDetails?.condition || ''}`.toLowerCase();
        return haystack.includes(term);
    });
    const linePrice = (x: CartItem) => x.price;
    const appliedCoupon = catalog?.coupons?.find(coupon => coupon.id === couponId);
    const ticket = calculateTicket(cart.map(item => ({ ...item, taxRate: Number(item.taxRate ?? settings.tax) })), appliedCoupon ? Number(appliedCoupon.amount) : discount, tip);
    const sub = ticket.subtotal, disc = ticket.discount, vat = ticket.tax, total = ticket.total;
    const salesPolicy = (serverBootstrap?.appSettings || {}) as Partial<Settings>;
    const maxManualDiscount = salesPolicy.maxDiscount !== undefined && salesPolicy.maxDiscount !== null && Number.isFinite(Number(salesPolicy.maxDiscount)) ? Math.floor(sub * Number(salesPolicy.maxDiscount)) / 100 : sub;
    useEffect(() => { if (pay === 'credit' && salesPolicy.allowCredit === false) setPay('cash'); }, [pay, salesPolicy.allowCredit]);
    useEffect(() => { if (!couponId && discount > maxManualDiscount) setDiscount(Math.max(0, maxManualDiscount)); }, [couponId, discount, maxManualDiscount]);
    const discountFor = (item: CartItem) => ticket.lines[cart.findIndex(row => row.id === item.id)]?.discount || 0;
    useEffect(() => { setHeld(serverBootstrap?.preferences?.heldSales || []); }, [serverBootstrap?.preferences?.heldSales]);
    useEffect(() => { if (!isCheckoutLocked()) { setCart([]); setCustomer(''); } }, [serverBootstrap?.selectedBranchId]);
    const add = (p: Omit<Product, "id"> & {
        id: string;
    }, customQty = 1) => { if (isCheckoutLocked()) return; setCart(c => { const hit = c.find(x => x.sku === p.sku); if (hit && quantityRules(p).maximum === 1)
        return c; return hit ? c.map(x => x.sku === p.sku ? { ...x, qty: clampCartQuantity(x.qty + customQty, quantityRules(x)) } : x) : [...c, { ...p, qty: clampCartQuantity(customQty, quantityRules(p)), discount: 0, saleUnit: p.unit || uomsFor(p)[0]?.id, deviceDetails: p.deviceDetails }]; }); };
    const handleBarcodeScanned = (scannedCode: string) => { const code = scannedCode.trim(); if (!code)
        return; const weightResult = parseWeightBarcode(code); if (weightResult.isWeightBarcode && weightResult.itemCode && weightResult.weightKg) {
        const matched = products.find(p => p.sku === weightResult.itemCode || p.barcode?.includes(weightResult.itemCode) || p.sku.endsWith(weightResult.itemCode));
        if (matched) {
            if (!acceptsKilogramWeight(matched)) { setError(weightUnitGuidance); setSearch(''); setShowCameraScanner(false); return; }
            add(matched, weightResult.weightKg);
            setSearch('');
            setShowCameraScanner(false);
            return;
        }
    } const directMatch = products.find(p => p.sku.toLowerCase() === code.toLowerCase() || p.barcode?.split(' ').includes(code) || p.deviceDetails?.imei1 === code || p.deviceDetails?.serial?.toLowerCase() === code.toLowerCase()); if (directMatch) {
        add(directMatch, 1);
        setSearch('');
        setShowCameraScanner(false);
        return;
    } setSearch(code); setShowCameraScanner(false); };
    const handleBarcodeSearchChange = (val: string) => { setSearch(val); if (val.length >= 12) {
        const weightResult = parseWeightBarcode(val.trim());
        if (weightResult.isWeightBarcode && weightResult.itemCode && weightResult.weightKg) {
            const matched = products.find(p => p.sku === weightResult.itemCode || p.barcode?.includes(weightResult.itemCode) || p.sku.endsWith(weightResult.itemCode));
            if (matched) {
                if (!acceptsKilogramWeight(matched)) { setError(weightUnitGuidance); setSearch(''); return; }
                add(matched, weightResult.weightKg);
                setSearch('');
                return;
            }
        }
        const directMatch = products.find(p => p.barcode?.split(' ').includes(val.trim()) || p.sku.toLowerCase() === val.trim().toLowerCase() || p.deviceDetails?.imei1 === val.trim() || p.deviceDetails?.imei2 === val.trim() || p.deviceDetails?.serial?.toLowerCase() === val.trim().toLowerCase());
        if (directMatch) {
            add(directMatch, 1);
            setSearch('');
        }
    } };
    // Local matches clear the field synchronously. Run the same scan logic
    // once when the requested remote result arrives, never on cart renders.
    useEffect(()=>{
        if(currentExtra && currentExtra.term===search.trim() && search.length>=12 && !isCheckoutLocked()){
            handleBarcodeSearchChange(search);
        }
    },[currentExtra]);
    const handleScaleRead = async () => { if (isCheckoutLocked()) return;
        const scaleTarget = cart[cart.length - 1];
        if (scaleTarget && quantityRules(scaleTarget).maximum === 1) {
            setError(lang === 'ar' ? 'الجهاز المسجل بسيريال أو IMEI يمثل قطعة واحدة ولا تُحدد كميته بالميزان.' : 'A serialized device represents one unit and cannot use a scale quantity.');
            return;
        }
        if (scaleTarget && !acceptsKilogramWeight(scaleTarget)) { setError(weightUnitGuidance); return; }
        setScaleReading(true); try {
        const result = await readWeightFromSerialScale();
        if (isCheckoutLocked()) return;
        if (result && result.weightKg > 0) {
            if (scaleTarget) {
                setCart(current => current.map(item => item.id === scaleTarget.id && acceptsKilogramWeight(item) ? { ...item, qty: clampCartQuantity(result.weightKg, quantityRules(item)) } : item));
                setWalletNotice(lang === 'ar' ? `تم قراءة وزن ${result.weightKg} كجم للصنف الأخير` : `Weighed ${result.weightKg} kg for last item`);
            }
            else {
                setError(lang === 'ar' ? `الوزن المقروء: ${result.weightKg} كجم. اختر صنفاً لإسناد الوزن إليه.` : `Weight: ${result.weightKg} kg. Select an item first.`);
            }
        }
    }
    catch (e: unknown) {
        setError(lang === 'ar' ? `خطأ في قراءة الميزان: ${e instanceof Error ? e.message : String(e)}` : `Scale error: ${e instanceof Error ? e.message : String(e)}`);
    }
    finally {
        setScaleReading(false);
    } };
    const finish = async () => { if (busy || checkoutInFlight.current || checkoutAttemptStore.get(cashierId)?.submitting || walletRecovery)
        return; let attempt = checkoutAttemptStore.get(cashierId)?.attempt || null; const isWallet = (pay === 'wallet' || pay === 'instapay') && total > 0; const isConfirmed = canConfirmWallet && walletConfirmed;
    if (!attempt) {
    if (!cart.length || pricingBusy || catalogError) return;
    if (salesPolicy.customerRequired && !customer) {
        setError(lang === 'ar' ? 'سياسة البيع تتطلب اختيار عميل قبل إتمام الفاتورة.' : 'The sales policy requires selecting a customer before checkout.'); return;
    }
    if (pay === 'credit' && salesPolicy.allowCredit === false) {
        setError(lang === 'ar' ? 'البيع الآجل غير مسموح في سياسة البيع.' : 'Credit sales are disabled by the sales policy.'); return;
    }
    if (isWallet && walletSenderPhone.trim() && !/^01[0125][0-9]{8}$/.test(walletSenderPhone.trim())) {
        setError(lang === 'ar' ? 'أدخل رقم هاتف محول صحيح.' : 'Enter a valid sender phone.'); return;
    } if (isWallet && paymentRef.trim() && !/^[A-Za-z0-9-]{3,120}$/.test(paymentRef.trim())) {
        setError(lang === 'ar' ? 'مرجع التحويل يجب أن يكون من 3 إلى 120 حرفاً أو رقماً أو شرطة.' : 'Transfer references must contain 3 to 120 letters, digits, or hyphens.'); return;
    } if (channel === 'ONLINE' && cart.some(item => item.bundleEnabled)) {
        setError(lang === 'ar' ? 'عروض الباقات متاحة من شاشة الكاشير فقط.' : 'Bundle offers are currently available at the POS only.');
        return;
    } if (channel === 'ONLINE' && (!externalPlatform.trim() || !externalOrderReference.trim())) {
        setError(lang === 'ar' ? 'أدخل اسم المنصة ورقم الطلب الخارجي' : 'Enter the online platform and external order ID');
        return;
    } if (pay === 'cash' && cashReceived < total) {
        setError(lang === 'ar' ? 'المدفوع أقل من الإجمالي' : 'Cash received is below total');
        return;
    } if (pay === 'split' && (Math.abs(splitCash + splitCard - total) > 0.01 || splitCash < 0 || splitCard < 0)) {
        setError(lang === 'ar' ? 'الدفع المختلط غير مكتمل' : 'Split payment incomplete');
        return;
    } if (!saleBranch || !saleWarehouse) {
        setError(lang === 'ar' ? 'لا توجد بيانات فرع أو مخزن من الخادم' : 'No server branch or warehouse is available');
        return;
    } }
    checkoutInFlight.current = true; setBusy(true); setError(''); setWalletNotice(''); try {
        if (!attempt) {
        const items = cart.map(item => { const serverProduct = serverProductMap.get(item.sku); if (!serverProduct?.hasPrice)
            throw new Error(`${lang === 'ar' ? 'لا يوجد سعر خادمي مُعتمد لهذا المنتج' : 'No active server price for this product'}: ${item.sku}`); return { productId: serverProduct.id, unitId: serverProduct.salesUnitId || serverProduct.inventoryUnitId, quantity: item.qty, discount: couponId ? 0 : discountFor(item), deviceScan: item.deviceScan }; });
        const paymentMethod = pay === 'cash' ? 'CASH' : pay === 'card' ? 'CARD' : pay === 'bank' ? 'BANK' : pay === 'wallet' || pay === 'instapay' ? 'WALLET' : pay === 'gift' ? 'GIFT' : 'CREDIT';
        const splitPayments: CheckoutRequest['payments'] = [{ method: 'CASH', amount: splitCash }, { method: 'CARD', amount: splitCard }];
        const payments: CheckoutRequest['payments'] = total === 0 ? [] : pay === 'split' ? splitPayments.filter(payment => payment.amount > 0) : [{ method: paymentMethod, amount: total, reference: paymentRef || undefined }];
        attempt = snapshotCheckoutAttempt({ branchId: saleBranch!.id, warehouseId: saleWarehouse!.id, shiftId: serverBootstrap?.openShift?.id ?? null, channel, externalPlatform: channel === 'ONLINE' ? externalPlatform.trim() : null, externalOrderReference: channel === 'ONLINE' ? externalOrderReference.trim() : null, items, payments, requestKey: requestId(), customerId: customer || null, couponId: couponId || null, expectedTotal: total, notes: note, tipTotal: tip }, isWallet ? { provider: pay === 'instapay' ? 'INSTAPAY' : 'VODAFONE_CASH', senderPhone: walletSenderPhone.trim(), amount: total, referenceNumber: paymentRef.trim() || undefined, confirmed: isConfirmed } : undefined);
        }
        attempt = checkoutAttemptStore.begin(cashierId, attempt);
        if (!attempt) return;
        setSelectedDeviceProduct(null);
        setShowCameraScanner(false);
        const result = await saveCheckout(attempt.sale, attempt.wallet);
        const payload = result.sale;
        checkoutAttemptStore.succeeded(cashierId, attempt);
        if (result.wallet?.kind === 'failed') {
            setWalletRecovery(result.wallet.recovery);
        } else if (result.wallet?.kind === 'registered') {
            setWalletNotice(result.wallet.status === 'CONFIRMED' ? (lang === 'ar' ? `تم حفظ الفاتورة ${payload.saleNumber} وتأكيد التحويل.` : `Invoice ${payload.saleNumber} saved and transfer confirmed.`) : (lang === 'ar' ? `تم حفظ الفاتورة ${payload.saleNumber}. حالة التحويل: ${result.wallet.status === 'PENDING' ? 'بانتظار التأكيد' : result.wallet.status}.` : `Invoice ${payload.saleNumber} saved. Transfer status: ${result.wallet.status}.`));
        }
        window.dispatchEvent(new Event('gerges-bootstrap-refresh'));
        setReceiptSaleId(payload.id);
        setCart([]);
        setDiscount(0);
        setTip(0);
        setCashReceived(0);
        setSplitCash(0);
        setSplitCard(0);
        setPaymentRef('');
        setWalletSenderPhone('');
        setWalletConfirmed(false);
        setChannel('POS');
        setExternalPlatform('');
        setExternalOrderReference('');
        // Clear per-sale customer context so it never leaks into the next walk-in invoice.
        setCustomer('');
        setNote('');
        setCouponId('');
        onDone({ id: payload.saleNumber, saleId: payload.id, total: payload.total });
    }
    catch (cause) {
        if (attempt) checkoutAttemptStore.failed(cashierId, attempt, cause);
        setError(cause instanceof Error ? cause.message : 'Sale could not be completed.');
    }
    finally {
        setBusy(false);
        checkoutInFlight.current = false;
    } };
    const retryWallet = async () => {
        if (!walletRecovery || checkoutInFlight.current) return;
        checkoutInFlight.current = true; setBusy(true);
        try {
            const status = await registerCheckoutWallet(walletRecovery.request);
            setWalletNotice(lang === 'ar' ? `تم تسجيل تحويل الفاتورة ${walletRecovery.saleNumber}. ${status === 'CONFIRMED' ? 'التحويل مؤكد.' : 'التحويل بانتظار المراجعة.'}` : `Transfer for invoice ${walletRecovery.saleNumber} registered. Status: ${status}.`);
            setWalletRecovery(null); window.dispatchEvent(new Event('gerges-bootstrap-refresh'));
        } catch (cause) {
            setWalletRecovery(current => current ? { ...current, message: cause instanceof Error ? cause.message : 'Wallet registration failed.' } : null);
        } finally { checkoutInFlight.current = false; setBusy(false); }
    };
    const hold = async () => { if (!cart.length || busy || isCheckoutLocked())
        return; setBusy(true); try {
        const next = [...held, cart];
        const response = await fetch('/api/preferences', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ heldSales: next }) });
        if (!response.ok)
            throw new Error('تعذر حفظ السلة المعلقة');
        setHeld(next);
        setCart([]);
    }
    catch (cause) {
        setError(cause instanceof Error ? cause.message : 'Hold failed');
    }
    finally {
        setBusy(false);
    } };
    const resume = async (i: number) => { if (busy || isCheckoutLocked())
        return; if (cart.length && !window.confirm(lang === 'ar' ? 'استبدال السلة الحالية؟' : 'Replace the current cart?'))
        return; setBusy(true); try {
        const lines=held[i] || [];
        const prices=lines.some(item=>!catalog?.products.some(p=>p.sku===item.sku))
            ? await loadCartPricing(lines) : catalog;
        const restored = repriceCart(lines, prices?.products || []);
        if (restored.some(item => !Number.isFinite(item.qty) || item.qty <= 0))
            throw new Error('Invalid held cart quantities.');
        const next = held.filter((_, index) => index !== i);
        const response = await fetch('/api/preferences', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ heldSales: next }) });
        if (!response.ok)
            throw new Error('تعذر استئناف السلة');
        if(prices && prices!==catalog)setCustomerCatalog(prices);
        setCart(restored);
        setHeld(next);
        setDiscount(0);
        setCouponId('');
        setPricingError('');
    }
    catch (cause) {
        setError(cause instanceof Error ? cause.message : 'Resume failed');
    }
    finally {
        setBusy(false);
    } };
    const paymentLabels: Record<string, [string, string]> = { cash: ['نقدي', 'Cash'], card: ['بطاقة', 'Card'], wallet: ['محفظة إلكترونية', 'E-wallet'], instapay: ['InstaPay', 'InstaPay'], bank: ['تحويل بنكي', 'Bank transfer'], credit: ['آجل', 'Credit'], gift: ['بطاقة هدية', 'Gift card'], split: ['مختلط', 'Split'] };
    // Mirror the server sales policy (src/lib/domain/sales.ts) so the cashier is never offered an option the server will reject.
    const paymentNames: Record<string, string> = Object.fromEntries(Object.entries(paymentLabels).filter(([key]) => key !== 'credit' || salesPolicy.allowCredit !== false).map(([key, [ar, en]]) => [key, lang === 'ar' ? ar : en]));
    const categoryIcon = (name: string) => name.includes('تليفون') ? Smartphone : name.includes('أجهز') ? Boxes : name.includes('إكسسوار') ? Tags : name.includes('مناديل') ? ReceiptText : name.includes('عناية') ? UserRoundCheck : name.includes('منظف') ? Sparkles : name.includes('ملابس') ? Package : name.includes('أحذية') ? ShoppingCart : name.includes('عطور') ? Gift : name.includes('غذائية') ? Apple : name.includes('مستلزمات') ? Boxes : Tags;
    const categoryLabel = category === 'all' ? (lang === 'ar' ? 'كل المنتجات' : 'All products') : category;
    return <div className="page"><div className="page-title"><div><div className="trail">{lang === 'ar' ? 'الكاشير / البيع' : 'POS / Checkout'}</div><h1>{lang === 'ar' ? 'كاشير متقدم' : 'Advanced Cashier'}</h1><p>{lang === 'ar' ? 'باركود، تعليق، خصم، وسائل دفع متعددة، مرجع تحويل، إكرامية، واستئناف.' : 'Barcode, holds, discounts, multiple payments, transfer reference, tips and resume.'}</p></div><div className="page-actions">{serverBootstrap?.openShift ? (<span className="status ok"><CheckCircle2 size={14}/>{lang === 'ar' ? `وردية متصلة (${serverBootstrap.openShift.registerName || 'الخادم'})` : `Shift active (${serverBootstrap.openShift.registerName || 'Server'})`}</span>) : serverBootstrap?.anyOpenShift ? (<button type="button" className="status warn" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, border: 'none', cursor: 'pointer' }} onClick={() => window.dispatchEvent(new CustomEvent('gerges-select-branch', { detail: serverBootstrap.anyOpenShift?.branchName }))}><Clock3 size={14}/>{lang === 'ar' ? `لديك وردية في ${serverBootstrap.anyOpenShift.branchName} — اضغط للتبديل` : `Open shift in ${serverBootstrap.anyOpenShift.branchName} — Switch`}</button>) : (<button type="button" className="status warn" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, border: 'none', cursor: 'pointer' }} onClick={() => window.dispatchEvent(new CustomEvent('gerges-go', { detail: 'shifts' }))}><Clock3 size={14}/>{lang === 'ar' ? 'لا توجد وردية مفتوحة — فتح وردية' : 'No open server shift — Open'}</button>)}</div></div>{error && <div className="server-error">{error}</div>}{walletNotice && <div className="server-success" role="status" style={{ display: 'flex', alignItems: 'center', gap: 6, margin: '8px 0' }}><CheckCircle size={15}/><span>{walletNotice}</span></div>}{walletRecovery && <div className="server-error" role="alert"><p>{lang === 'ar' ? `الفاتورة ${walletRecovery.saleNumber} محفوظة. تعذر تسجيل تحويل المحفظة. إعادة المحاولة تسجل التحويل فقط.` : `Invoice ${walletRecovery.saleNumber} is saved. Wallet registration failed. Retrying registers only the transfer.`}</p><p>{walletRecovery.message}</p><button type="button" disabled={busy} onClick={() => void retryWallet()}>{lang === 'ar' ? 'إعادة تسجيل التحويل للفاتورة المحفوظة' : 'Retry transfer for the saved invoice'}</button><button type="button" onClick={() => setReceiptSaleId(walletRecovery.request.saleId || '')}>{lang === 'ar' ? 'عرض الفاتورة المحفوظة' : 'View saved invoice'}</button></div>}{catalogError && <div className="server-error" role="alert">{catalogError}<button onClick={() => { setPricingRetry(value => value + 1); window.dispatchEvent(new Event('gerges-bootstrap-refresh')); }}>{lang === 'ar' ? 'إعادة تحميل الأسعار' : 'Reload prices'}</button></div>}
   {checkoutAttempt && (checkoutAttempt.uncertain || !busy) && <div className="server-error" role="alert"><p>{lang === 'ar' ? 'نتيجة عملية البيع غير مؤكدة. السلة والدفع مقفولان لحماية العملية من التكرار. إعادة المحاولة ترسل نفس الطلب الأصلي للتحقق من حفظه، حتى لو تغيّر الفرع أو الأسعار.' : 'The checkout result is unverified. Cart and payment edits are locked to prevent duplicates. Retry sends the original request to verify whether it was saved, even if branch or prices changed.'}</p>{checkoutAttempt.conflict && <p>{lang === 'ar' ? 'الخادم أبلغ عن تعارض. احتفظ بمرجع الطلب وراجع الفواتير مع المسؤول قبل تسجيل أي عملية بديلة.' : 'The server reported a conflict. Keep this request reference and review invoices with an administrator before recording a replacement.'}</p>}<p>{lang === 'ar' ? 'مرجع الطلب: ' : 'Request reference: '}<code>{checkoutAttempt.sale.requestKey}</code>{' · '}{money(checkoutAttempt.sale.expectedTotal || 0)} {lang === 'ar' ? 'ج.م' : 'EGP'}</p><p>{lang === 'ar' ? 'لا تُعد تحميل الصفحة أو تُغلقها قبل التحقق من الفاتورة. يمكنك الرجوع للكاشير داخل الموقع دون فقد الطلب.' : 'Keep this page open until the invoice is verified. You can reopen POS within this app without losing the request.'}</p><button type="button" disabled={busy} onClick={() => void finish()}>{busy ? (lang === 'ar' ? 'جارٍ التحقق من العملية…' : 'Verifying checkout…') : (lang === 'ar' ? 'التحقق وإعادة محاولة نفس الطلب' : 'Verify and retry original request')}</button></div>}
   <fieldset disabled={checkoutLocked} aria-label={lang === 'ar' ? 'أصناف وبيانات الدفع' : 'Cart and payment details'} style={{ border: 0, margin: 0, padding: 0, minWidth: 0, width: '100%' }}><div className="pos-layout" inert={checkoutLocked} aria-busy={busy}><div className="card pos-cart"><div className="pos-cart-top"><div><b>{lang === 'ar' ? 'السلة الحالية' : 'Current Ticket'}</b><small>{saleBranch?.name}</small></div><div className="shift-pill"><Clock3 size={14}/>{serverBootstrap?.actor.displayName || (lang === 'ar' ? '\u0627\u0644\u0643\u0627\u0634\u064a\u0631' : 'Cashier')}</div></div>{held.length > 0 && (<div className="held-box pos-held-bar" role="region" aria-label={lang === 'ar' ? 'الفواتير المعلقة' : 'Held tickets'}><div className="pos-held-bar-head"><div className="pos-held-bar-title"><Clock3 size={14}/><b>{lang === 'ar' ? 'فواتير معلقة' : 'Held Tickets'}</b><span className="held-count-badge">{held.length}</span></div><small>{lang === 'ar' ? 'اضغط لاستئناف الفاتورة' : 'Click to resume'}</small></div><div className="pos-held-list">{held.map((h, i) => (<button key={i} type="button" className="held-ticket-btn" onClick={() => resume(i)} title={lang === 'ar' ? `استئناف الفاتورة #${i + 1}` : `Resume ticket #${i + 1}`}><span className="held-ticket-tag">#{i + 1}</span><span className="held-ticket-summary">{h.reduce((s, x) => s + x.qty, 0)} {lang === 'ar' ? 'صنف' : 'items'}</span><b className="held-ticket-amount">{money(h.reduce((s, x) => s + x.price * x.qty, 0))} <small>ج.م</small></b></button>))}</div></div>)}<div className="pos-summary-head"><span>{lang === 'ar' ? 'الأصناف' : 'Items'} <b>{cart.reduce((s, x) => s + x.qty, 0)}</b></span><span>{lang === 'ar' ? 'الإجمالي' : 'Total'} <b>{money(total)} ج.م</b></span></div>
   <div className="pos-cart-items-wrapper">
     {cart.length ? (<div className="pos-cart-list">
         {cart.map(it => (<div className="cart-item-card" key={it.id}>
             <div className="cart-item-header">
               <div className="cart-item-info">
                 <span className="cart-item-name">{lang === 'ar' ? it.ar : it.en}</span>
                 <div className="cart-item-meta">
                   <span className="cart-item-sku">{it.sku}</span>
                   {(it.serverUnitName || it.saleUnit || it.unit) && <span className="cart-item-unit-tag">{it.serverUnitName || it.saleUnit || it.unit}</span>}
                 </div>
               </div>
               <button type="button" className="cart-item-remove-btn" aria-label={lang === 'ar' ? `حذف ${it.ar} من السلة` : `Remove ${it.en} from cart`} title={lang === 'ar' ? 'حذف الصنف' : 'Remove item'} onClick={() => setCart(current => current.filter(item => item.id !== it.id))}><Trash2 size={14}/></button>
             </div>
             {it.bundleEnabled && <div className="cart-item-bundle-info"><small><b>{lang === 'ar' ? 'العرض يشمل: ' : 'Included: '}</b>{it.bundleComponents?.map(component => component.name + ' × ' + component.quantity + ' ' + component.unitName).join(' · ')}</small></div>}
             {it.bundleRequiresDeviceScan && <div className="cart-item-device-scan"><input aria-label={lang === 'ar' ? 'امسح سيريال أو IMEI الجهاز داخل العرض' : 'Scan the device in this offer'} placeholder={lang === 'ar' ? 'مسح سيريال أو IMEI...' : 'Serial / IMEI'} value={it.deviceScan || ''} onChange={event => setCart(current => current.map(row => row.id === it.id ? { ...row, deviceScan: event.target.value } : row))}/></div>}
             {it.deviceDetails && (<div style={{ margin: '6px 0', padding: '6px 8px', background: 'rgba(16,75,96,0.04)', borderRadius: 6, border: '1px dashed var(--line)' }}>
                 <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginBottom: 4 }}>
                   {it.deviceDetails.storageGb && <span className="dev-chip chip-storage">{it.deviceDetails.storageGb}GB</span>}
                   {it.deviceDetails.condition && <span className="dev-chip chip-condition">{it.deviceDetails.condition === 'NEW' ? (lang === 'ar' ? 'جديد' : 'NEW') : (lang === 'ar' ? 'كسر زيرو' : 'USED')}</span>}
                   {it.deviceDetails.color && <span className="dev-chip chip-color">{it.deviceDetails.color}</span>}
                   {it.deviceDetails.batteryHealth && <span className="dev-chip chip-battery">🔋 {it.deviceDetails.batteryHealth}%</span>}
                 </div>
                 <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                   <Smartphone size={13} color="var(--primary)"/>
                   <input aria-label={lang === 'ar' ? 'سيريال أو IMEI الجهاز المباع' : 'Device Serial / IMEI'} placeholder={lang === 'ar' ? 'سيريال أو IMEI الجهاز المباع للعميل...' : 'Sold Device IMEI / Serial...'} value={it.deviceScan || ''} onChange={event => setCart(current => current.map(row => row.id === it.id ? { ...row, deviceScan: event.target.value } : row))} style={{ flex: 1, border: 'none', background: 'transparent', fontSize: 11.5, outline: 'none', color: 'var(--primary)', fontWeight: 600 }}/>
                 </div>
               </div>)}
             <div className="cart-item-footer">
               <div className="cart-item-price-unit"><span className="price-label">{money(linePrice(it))}</span><span className="price-currency">ج.م</span></div>
               <div className="cart-item-stepper">
                 <button type="button" className="stepper-btn" disabled={quantityRules(it).maximum === 1 || it.qty <= quantityRules(it).minimum} aria-label={lang === 'ar' ? 'تقليل الكمية' : 'Decrease quantity'} onClick={() => setCart(c => c.map(x => x.id === it.id ? { ...x, qty: clampCartQuantity(x.qty - 1, quantityRules(x)) } : x))}><Minus size={18} aria-hidden="true"/></button>
                 <input aria-label={lang === 'ar' ? `كمية ${it.ar}` : `Quantity ${it.en}`} className="stepper-input" type="number" min={quantityRules(it).minimum} step={quantityRules(it).step} disabled={quantityRules(it).maximum === 1} max={quantityRules(it).maximum} value={it.qty} onChange={e => setCart(c => c.map(x => x.id === it.id ? { ...x, qty: clampCartQuantity(Number(e.target.value), quantityRules(x)) } : x))}/>
                 <button type="button" className="stepper-btn" disabled={quantityRules(it).maximum === 1} aria-label={lang === 'ar' ? 'زيادة الكمية' : 'Increase quantity'} title={quantityRules(it).maximum === 1 ? (lang === 'ar' ? 'الجهاز المسجل بسيريال أو IMEI يمثل قطعة واحدة.' : 'Each identified device represents one unit.') : undefined} onClick={() => setCart(c => c.map(x => x.id === it.id ? { ...x, qty: clampCartQuantity(x.qty + 1, quantityRules(x)) } : x))}><Plus size={18} aria-hidden="true"/></button>
               </div>
               <div className="cart-item-total"><span className="line-total-amount">{money(linePrice(it) * it.qty)}</span><span className="line-total-currency">ج.م</span></div>
             </div>
           </div>))}
       </div>) : (<div className="empty-cart-state">
         <div className="empty-cart-icon"><ShoppingCart size={28}/></div>
         <b>{lang === 'ar' ? 'السلة فارغة' : 'Cart is empty'}</b>
         <p>{lang === 'ar' ? 'اختر أصنافاً من الكتالوج أو امسح الباركود للبدء' : 'Add items from catalog or scan barcode'}</p>
       </div>)}
   </div>
   <div className="pos-controls-modern">
     <div className="pos-control-row customer-row">
       <div className="control-field flex-grow">
         <label>{lang === 'ar' ? 'العميل' : 'Customer'}</label>
         <select value={customer} onChange={e => setCustomer(e.target.value)}>
           <option value="">{lang === 'ar' ? 'عميل نقدي' : 'Cash customer'}</option>
           {serverBootstrap?.customers?.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
         </select>
       </div>
       {customer && Boolean(catalog?.coupons?.length) && (<div className="control-field coupon-field">
           <label>{lang === 'ar' ? 'مكافأة الولاء' : 'Loyalty reward'}</label>
           <select value={couponId} onChange={event => setCouponId(event.target.value)}>
             <option value=''>{lang === 'ar' ? 'بدون مكافأة' : 'No reward'}</option>
             {catalog?.coupons?.map(coupon => <option key={coupon.id} value={coupon.id}>{coupon.name} — {money(Number(coupon.amount))}</option>)}
           </select>
         </div>)}
     </div>
     <div className="pos-control-row three-cols">
       <div className="control-field">
         <label>{lang === 'ar' ? 'مصدر البيع' : 'Sales channel'}</label>
         <select value={channel} onChange={e => setChannel(e.target.value as 'POS' | 'ONLINE')}>
           <option value="POS">{lang === 'ar' ? 'الكاشير' : 'POS'}</option>
           <option value="ONLINE">{lang === 'ar' ? 'طلب أونلاين' : 'Online order'}</option>
         </select>
       </div>
       <div className="control-field">
         <label>{lang === 'ar' ? 'الخصم (ج.م)' : 'Discount (EGP)'}</label>
         <input type="number" min="0" max={maxManualDiscount} disabled={Boolean(couponId)} value={discount} onChange={e => setDiscount(Math.min(maxManualDiscount, Math.max(0, Number(e.target.value) || 0)))}/>
       </div>
       <div className="control-field">
         <label>{lang === 'ar' ? 'إكرامية (ج.م)' : 'Tip (EGP)'}</label>
         <input type="number" min="0" value={tip} onChange={e => setTip(Math.max(0, Number(e.target.value) || 0))}/>
       </div>
     </div>
     {channel === 'ONLINE' && (<div className="pos-control-row two-cols">
         <div className="control-field">
           <label>{lang === 'ar' ? 'المنصة الإلكترونية' : 'Online platform'}</label>
           <input value={externalPlatform} onChange={e => setExternalPlatform(e.target.value)} placeholder="Website / Marketplace"/>
         </div>
         <div className="control-field">
           <label>{lang === 'ar' ? 'رقم الطلب الخارجي' : 'External order ID'}</label>
           <input value={externalOrderReference} onChange={e => setExternalOrderReference(e.target.value)}/>
         </div>
       </div>)}
     <div className="pos-control-row full-width">
       <div className="control-field">
         <label>{lang === 'ar' ? 'ملاحظات الفاتورة' : 'Invoice Notes'}</label>
         <input value={note} onChange={e => setNote(e.target.value)} placeholder={lang === 'ar' ? 'ملاحظة خاصة بالطلب أو التسليم...' : 'Optional order notes...'}/>
       </div>
     </div>
   </div>
  {(pay === 'cash' || (pay === 'split' && splitCash > 0)) && !serverBootstrap?.openShift && (
    <div className="server-warning" role="status" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8, margin: '8px 0' }}>
      <span>
        {serverBootstrap?.anyOpenShift
          ? (lang === 'ar'
              ? `البيع النقدي في هذا الفرع يحتاج تبديل الهيدر لفرع الوردية المفتوحة (${serverBootstrap.anyOpenShift.branchName}) أو إغلاقها وفتح وردية هنا.`
              : `Cash sales in this branch require switching to your active shift branch (${serverBootstrap.anyOpenShift.branchName}) or closing it first.`)
          : (lang === 'ar'
              ? 'البيع النقدي يتطلب فتح وردية كاشير أولاً.'
              : 'Cash sales require opening a cashier shift first.')}
      </span>
      <button
        type="button"
        onClick={() => serverBootstrap?.anyOpenShift
          ? window.dispatchEvent(new CustomEvent('gerges-select-branch', { detail: serverBootstrap.anyOpenShift.branchName }))
          : window.dispatchEvent(new CustomEvent('gerges-go', { detail: 'shifts' }))}
      >
        {serverBootstrap?.anyOpenShift
          ? (lang === 'ar' ? `الانتقال إلى ${serverBootstrap.anyOpenShift.branchName}` : `Switch to ${serverBootstrap.anyOpenShift.branchName}`)
          : (lang === 'ar' ? 'فتح شاشة الورديات' : 'Open Shifts')}
      </button>
    </div>
  )}
  <div className="payment-row"><div className="payment-options"><div className="payment-title">{lang === 'ar' ? 'طريقة الدفع' : 'Payment method'}</div><div className="payment-methods">{Object.entries(paymentNames).map(([k, n]) => <button type="button" key={k} aria-pressed={pay === k} className={pay === k ? 'selected' : ''} onClick={() => setPay(k)}><span>{n}</span></button>)}</div>{pay === 'cash' && <div className="pay-inputs"><label>{lang === 'ar' ? 'المبلغ المستلم' : 'Cash received'}<input type="number" min="0" inputMode="decimal" value={cashReceived} onChange={e => setCashReceived(Number(e.target.value) || 0)}/></label><div className="quick-cash" aria-label={lang === 'ar' ? 'مبالغ سريعة' : 'Quick amounts'}>{[50, 100, 200, 500, Math.ceil(total / 50) * 50].filter((v, i, a) => a.indexOf(v) === i).map(v => <button type="button" key={v} onClick={() => setCashReceived(v)}>{v}</button>)}</div></div>}{pay === 'split' && <div className="pay-inputs split-inputs"><label>{lang === 'ar' ? 'نقدي' : 'Cash'}<input type="number" min="0" inputMode="decimal" value={splitCash} onChange={e => setSplitCash(Number(e.target.value) || 0)}/></label><label>{lang === 'ar' ? 'بطاقة' : 'Card'}<input type="number" min="0" inputMode="decimal" value={splitCard} onChange={e => setSplitCard(Number(e.target.value) || 0)}/></label></div>}{['bank', 'credit', 'gift'].includes(pay) && <div className="pay-inputs"><label>{pay === 'gift' ? (lang === 'ar' ? 'كود بطاقة الهدية' : 'Gift card code') : (lang === 'ar' ? 'مرجع العملية / رقم التحويل' : 'Payment reference')}<input maxLength={120} value={paymentRef} onChange={e => setPaymentRef(e.target.value)}/></label></div>}{['wallet', 'instapay'].includes(pay) && <div style={{ marginTop: 10, padding: 12, background: 'rgba(244,182,32,0.08)', border: '1.5px solid #f4b620', borderRadius: 8, boxShadow: '0 2px 8px rgba(244,182,32,0.08)' }}><div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 'bold', color: 'var(--primary)', fontSize: 13 }}><Smartphone size={16} color="#d97706"/><span>{pay === 'instapay' ? (lang === 'ar' ? 'الدفع عبر InstaPay' : 'Pay with InstaPay') : (lang === 'ar' ? 'الدفع عبر المحفظة الإلكترونية (فودافون كاش / غيرها)' : 'Pay with Mobile Wallet')}</span></div><div style={{ margin: '6px 0 8px', padding: '5px 8px', background: 'rgba(16,75,96,0.08)', borderRadius: 5, fontSize: 12, fontWeight: 'bold', color: 'var(--primary)' }}>{lang === 'ar' ? `رقم المحفظة / انستاباي الخاص بالإدارة: ${DEFAULT_MERCHANT_PHONE}` : `Admin receiver: ${DEFAULT_MERCHANT_PHONE}`}</div><div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 6 }}><label style={{ fontSize: 11, fontWeight: 600 }}>{lang === 'ar' ? 'رقم هاتف الراسل' : 'Sender Phone'}<input maxLength={11} value={walletSenderPhone} onChange={e => setWalletSenderPhone(e.target.value)} placeholder="01xxxxxxxxx" style={{ width: '100%', marginTop: 3, padding: '6px 8px', border: '1px solid var(--line)', borderRadius: 5, fontSize: 12 }}/></label><label style={{ fontSize: 11, fontWeight: 600 }}>{lang === 'ar' ? 'رقم العملية / المرجع' : 'Transaction Ref'}<input maxLength={120} value={paymentRef} onChange={e => setPaymentRef(e.target.value)} placeholder={pay === 'instapay' ? 'IP-xxxx' : 'VF-xxxx'} style={{ width: '100%', marginTop: 3, padding: '6px 8px', border: '1px solid var(--line)', borderRadius: 5, fontSize: 12 }}/></label></div><div style={{ marginTop: 10, padding: '8px 10px', background: walletConfirmed ? 'rgba(22,163,74,0.12)' : 'var(--surface-soft, rgba(255,255,255,0.06))', border: walletConfirmed ? '1.5px solid #16a34a' : '1.5px dashed #f59e0b', borderRadius: 6, transition: 'all 0.2s ease' }}><label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', margin: 0 }}><input type="checkbox" disabled={!canConfirmWallet} checked={canConfirmWallet && walletConfirmed} onChange={e => setWalletConfirmed(e.target.checked)} style={{ width: 18, height: 18, accentColor: '#16a34a', cursor: 'pointer' }}/><span style={{ fontSize: 12, fontWeight: 700, color: walletConfirmed ? 'var(--state-success-text, #4ade80)' : 'var(--state-warn-text, #f59e0b)' }}>{lang === 'ar' ? (pay === 'instapay' ? 'تم التأكد من استلام التحويل عبر InstaPay بنجاح' : 'تم التأكد من استلام التحويل عبر المحفظة بنجاح') : 'Confirm transfer received & verified'}</span>{walletConfirmed && <CheckCircle size={16} color="#16a34a" style={{ marginInlineStart: 'auto' }}/>}</label></div><button type="button" disabled={busy || Boolean(walletRecovery) || pricingBusy || Boolean(catalogError) || !cart.length} onClick={() => void finish()} style={{ width: '100%', marginTop: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, padding: '10px 14px', background: walletConfirmed ? 'linear-gradient(135deg, #15803d, #16a34a)' : 'linear-gradient(135deg, #d97706, #b45309)', color: '#ffffff', border: 'none', borderRadius: 6, fontWeight: 'bold', fontSize: 12.5, cursor: (!cart.length || busy || pricingBusy) ? 'not-allowed' : 'pointer', boxShadow: '0 2px 6px rgba(0,0,0,0.15)', transition: 'all 0.2s ease' }}><CheckCircle2 size={16}/><span>{busy ? (lang === 'ar' ? 'جارٍ تسجيل التحويل وإصدار الفاتورة…' : 'Issuing invoice…') : (lang === 'ar' ? `${canConfirmWallet && walletConfirmed ? 'تأكيد' : 'تسجيل'} التحويل وإصدار الفاتورة (${money(total)} ج.م)` : `${canConfirmWallet && walletConfirmed ? 'Confirm' : 'Register'} transfer & issue invoice (${money(total)} EGP)`)}</span></button></div>}</div><div className="totals"><div><span>{lang === 'ar' ? 'الإجمالي قبل الضريبة' : 'Subtotal'}</span><b>{money(sub)} <small>{lang === 'ar' ? 'ج.م' : 'EGP'}</small></b></div><div><span>{lang === 'ar' ? 'الخصم' : 'Discount'}</span><b className="discount-value">−{money(disc)} <small>{lang === 'ar' ? 'ج.م' : 'EGP'}</small></b></div><div><span>{lang === 'ar' ? 'ضريبة الأصناف' : 'Item taxes'}</span><b>{money(vat)} <small>{lang === 'ar' ? 'ج.م' : 'EGP'}</small></b></div><div><span>{lang === 'ar' ? 'الإكرامية' : 'Tip'}</span><b>{money(tip)} <small>{lang === 'ar' ? 'ج.م' : 'EGP'}</small></b></div><div className="grand"><span>{lang === 'ar' ? 'الإجمالي النهائي' : 'Grand total'}</span><b>{money(total)} <small>{lang === 'ar' ? 'ج.م' : 'EGP'}</small></b></div>{pay === 'cash' && <div className="change-row"><span>{lang === 'ar' ? 'الباقي' : 'Change'}</span><b>{money(Math.max(0, cashReceived - total))} <small>{lang === 'ar' ? 'ج.م' : 'EGP'}</small></b></div>}{pay === 'split' && <div className="change-row"><span>{lang === 'ar' ? 'المتبقي' : 'Remaining'}</span><b>{money(Math.max(0, total - splitCash - splitCard))} <small>{lang === 'ar' ? 'ج.م' : 'EGP'}</small></b></div>}</div></div>
  <div className="page-actions pos-bottom"><button disabled={!cart.length} onClick={() => setCart([])}><Trash2 size={16}/>{lang === 'ar' ? 'إلغاء' : 'Clear'}</button><button type="button" onClick={hold} disabled={!settings.holdSales || !cart.length} title={lang === 'ar' ? (held.length ? `تعليق السلة الحالية (يوجد ${held.length} معلق)` : 'تعليق السلة الحالية') : 'Hold current ticket'} className={`pos-hold-btn ${held.length > 0 ? 'has-held' : ''}`}><Clock3 size={16}/><span>{lang === 'ar' ? 'تعليق' : 'Hold'}</span>{held.length > 0 && <span className="held-counter-pill">{held.length}</span>}</button><button disabled={!cart.length} onClick={() => setCart(c => [...c].sort((a, b) => a.ar.localeCompare(b.ar)))}><SlidersHorizontal size={16}/>{lang === 'ar' ? 'ترتيب' : 'Sort'}</button><button className="primary" disabled={busy || Boolean(walletRecovery) || pricingBusy || Boolean(catalogError) || !cart.length} onClick={() => void finish()}><CheckCircle2 size={16}/>{busy ? (lang === 'ar' ? 'جارٍ الحفظ...' : 'Saving...') : (['wallet', 'instapay'].includes(pay) ? (lang === 'ar' ? (canConfirmWallet && walletConfirmed ? 'تأكيد وإصدار الفاتورة' : 'تسجيل المحفظة وإصدار الفاتورة') : 'Register wallet & issue invoice') : (lang === 'ar' ? 'إتمام البيع' : 'Complete Sale'))}</button></div></div>
  <div className="card pos-catalog"><div className="catalog-heading"><div><span className="eyebrow">{lang === 'ar' ? 'اختار قسم' : 'Choose a department'}</span><h3>{lang === 'ar' ? 'كتالوج المنتجات' : 'Product catalog'}</h3><p>{lang === 'ar' ? 'المنتجات والأسعار المتاحة من قاعدة البيانات فقط.' : 'Only database products with an active sales price are available.'}</p></div><span className="status ok">{products.length} SKU</span></div><div className="catalog-search"><Search size={16}/><input aria-label={lang === "ar" ? "بحث في كتالوج المنتجات بالاسم أو الكود أو الباركود" : "Search product catalog by name, SKU or barcode"} type="search" autoFocus={settings.barcodeAutoFocus} value={search} onChange={e => handleBarcodeSearchChange(e.target.value)} placeholder={lang === 'ar' ? 'ابحث باسم أو SKU أو باركود' : 'Search name, SKU or barcode'}/><button type="button" aria-label={lang === 'ar' ? 'مسح بالكاميرا' : 'Scan with Camera'} title={lang === 'ar' ? 'مسح بالكاميرا' : 'Scan with Camera'} onClick={() => setShowCameraScanner(true)}><Camera size={15}/></button><button type="button" aria-label={lang === 'ar' ? 'قراءة من الميزان الإلكتروني' : 'Read from Scale'} title={lang === 'ar' ? 'قراءة من الميزان الإلكتروني' : 'Read from Scale'} onClick={handleScaleRead} disabled={scaleReading}><Scale size={15}/></button><button aria-label={lang === 'ar' ? 'مسح البحث' : 'Clear search'} onClick={() => setSearch('')}><ScanLine size={15}/></button></div>
    <div className="phone-shop-quick-filters">
  {[
            { id: 'all', label: lang === 'ar' ? '📱 كل الأجهزة والمنتجات' : 'All Devices' },
            { id: 'new', label: lang === 'ar' ? '✨ جديد بالكرتونة' : 'Brand New' },
            { id: 'used', label: lang === 'ar' ? '🔄 كسر زيرو ومستعمل' : 'Pre-Owned' },
            { id: 'apple', label: lang === 'ar' ? '🍏 أبل iPhone' : 'Apple' },
            { id: 'samsung', label: lang === 'ar' ? '⚡ سامسونج Galaxy' : 'Samsung' },
            { id: 'accessories', label: lang === 'ar' ? '🔌 إكسسوارات وشواحن' : 'Accessories' },
        ].map(f => (<button type="button" key={f.id} aria-pressed={phoneFilter === f.id} className={`phone-filter-pill ${phoneFilter === f.id ? 'active' : ''}`} onClick={() => setPhoneFilter(f.id as typeof phoneFilter)}>
      {f.label}
    </button>))}
    </div>
    <div className="category-grid"><button className={`category-card category-all ${category === 'all' ? 'selected' : ''}`} onClick={() => setCategory('all')}><span className="category-icon"><Layers3 size={20}/></span><span><b>{lang === 'ar' ? 'الكل' : 'All products'}</b><small>{products.length} {lang === 'ar' ? 'صنف' : 'items'}</small></span><ChevronLeft size={16}/></button>{cats.map(c => { const Icon = categoryIcon(c); const count = products.filter(p => p.category === c).length; return <button key={c} className={`category-card ${category === c ? 'selected' : ''}`} onClick={() => setCategory(c)}><span className="category-icon"><Icon size={20}/></span><span><b>{c}</b><small>{count} {lang === 'ar' ? 'صنف' : 'items'}</small></span><ChevronLeft size={16}/></button>; })}</div><div className="products-heading"><div><h4>{categoryLabel}</h4><span>{filtered.length} {lang === 'ar' ? 'منتج متاح' : 'products available'}</span></div>{category !== 'all' && <button onClick={() => setCategory('all')}><X size={14}/>{lang === 'ar' ? 'عرض الكل' : 'Show all'}</button>}</div><div className="product-grid">{filtered.length ? filtered.slice(0, 80).map(p => (<div key={p.id} className="product-card"><button type="button" className="product-card-add" aria-label={lang === "ar" ? `إضافة ${p.ar} إلى السلة` : `Add ${p.en} to ticket`} disabled={Boolean(quantityRules(p).maximum === 1 && cart.some(item => item.sku === p.sku))} onClick={() => add(p)}>
    <div className="product-card-top">
      <span className="prod-icon">{p.deviceDetails ? <Smartphone size={18}/> : <Package size={18}/>}</span>
    </div>
    <b>{lang === 'ar' ? p.ar : p.en}</b>
    <small>{p.sku}</small>
    {p.deviceDetails && (<div className="device-chips-row">
        {p.deviceDetails.storageGb && <span className="dev-chip chip-storage">{p.deviceDetails.storageGb}GB</span>}
        {p.deviceDetails.ramGb && <span className="dev-chip chip-ram">{p.deviceDetails.ramGb}GB RAM</span>}
        {p.deviceDetails.batteryHealth && (<span className={`dev-chip chip-battery ${p.deviceDetails.batteryHealth >= 90 ? 'battery-great' : p.deviceDetails.batteryHealth >= 80 ? 'battery-good' : 'battery-low'}`}>
            🔋 {p.deviceDetails.batteryHealth}%
          </span>)}
        {p.deviceDetails.condition && (<span className="dev-chip chip-condition">
            {p.deviceDetails.condition === 'NEW' ? (lang === 'ar' ? 'جديد' : 'NEW') : (lang === 'ar' ? 'كسر زيرو' : 'USED')}
          </span>)}
        {p.deviceDetails.color && <span className="dev-chip chip-color">{p.deviceDetails.color}</span>}
        {p.deviceDetails.warrantyMonths ? (<span className="dev-chip chip-warranty">
            <ShieldCheck size={10} style={{ display: 'inline', marginInlineEnd: 2 }}/>
            {p.deviceDetails.warrantyMonths} {lang === 'ar' ? 'ش' : 'M'}
          </span>) : null}
      </div>)}
    {p.bundleEnabled && <small className="product-bundle-summary">{lang === 'ar' ? 'العرض يشمل' : 'Includes'}: {p.bundleComponents?.map(component => component.name + ' × ' + component.quantity + ' ' + component.unitName).join(' · ')}</small>}
    <strong>{money(unitPrice(p, p.unit))} / {p.serverUnitName || defaultUOMs.find(u => u.id === p.unit)?.symbol || p.unit || 'pcs'} {lang === 'ar' ? 'ج.م' : 'EGP'}</strong>
    <small className="add-hint">{lang === 'ar' ? 'سعر وحدة البيع المعتمدة' : 'Active sales unit price'}</small>
    <span className={`stock-dot ${p.stock > 5 ? 'stock-ok' : p.stock > 0 ? 'stock-low' : 'stock-zero'}`} title={lang === 'ar' ? `المتاح بالمخزن: ${p.stock}` : `Stock: ${p.stock}`}>{p.stock}</span>
  </button>{p.deviceDetails && <button type="button" className="device-info-badge product-card-details" aria-label={lang === "ar" ? `مواصفات ${p.ar} والسيريال` : `${p.en} specs and serial`} onClick={() => setSelectedDeviceProduct(p)}><Info size={12}/><span>{lang === "ar" ? "مواصفات" : "Specs"}</span></button>}</div>)) : <div className="empty-state">{lang === 'ar' ? 'لا توجد منتجات لها سعر بيع معتمد على الخادم.' : 'No products have an active server sales price.'}</div>}</div>{filtered.length > 80 && <p role="status" className="server-warning" style={{ marginTop: 10 }}>{lang === 'ar' ? `معروض أول 80 صنفًا من أصل ${filtered.length} صنف مطابق — استخدم البحث أو التصنيف أو الباركود للوصول السريع.` : `Showing first 80 of ${filtered.length} matching products — use search, categories, or barcode scan to narrow.`}</p>}</div></div></fieldset>{showCameraScanner && <MobileBarcodeScanner lang={lang} onScan={handleBarcodeScanned} onClose={() => setShowCameraScanner(false)}/>}{receiptSaleId && <ServerInvoice key={receiptSaleId} saleId={receiptSaleId} lang={lang} autoPrint={settings.printAfterSale} onClose={() => setReceiptSaleId('')}/>}
        {selectedDeviceProduct && typeof document !== 'undefined' && createPortal(<div className="invoice-modal-backdrop pos-specs-modal-backdrop" dir={lang === 'ar' ? 'rtl' : 'ltr'} onClick={() => setSelectedDeviceProduct(null)}>
    <div ref={deviceDialogRef} className="pos-specs-dialog modal" role="dialog" aria-modal="true" aria-labelledby="pos-device-dialog-title" tabIndex={-1} onClick={e => e.stopPropagation()}>
      <div className="modal-head">
        <div className="pos-specs-head-title" style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
          <Smartphone size={20} color="var(--primary)" style={{ flexShrink: 0 }}/>
          <h3 id="pos-device-dialog-title" style={{ margin: 0, overflowWrap: 'anywhere' }}><bdi>{lang === 'ar' ? selectedDeviceProduct.ar : selectedDeviceProduct.en}</bdi></h3>
        </div>
        <button type="button" aria-label={lang === 'ar' ? 'إغلاق تفاصيل المنتج' : 'Close product details'} onClick={() => setSelectedDeviceProduct(null)}><X size={18}/></button>
      </div>
      <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div className="pos-specs-summary">
          <div className="pos-specs-price-block">
            <span className="pos-specs-summary-label">{lang === 'ar' ? 'سعر البيع المعتمد' : 'Official Sale Price'}</span>
            <strong className="pos-specs-summary-price">
              <bdi dir="ltr">{money(unitPrice(selectedDeviceProduct, selectedDeviceProduct.unit))}</bdi>{' '}
              <span>{lang === 'ar' ? 'ج.م' : 'EGP'}</span>
            </strong>
          </div>
          <div className="pos-specs-stock-block">
            <span className="pos-specs-summary-label">{lang === 'ar' ? 'المخزون الحالي بالفرع' : 'Current Stock'}</span>
            <span className={`status ${selectedDeviceProduct.stock > 0 ? 'ok' : 'danger'} pos-specs-stock-badge`}>
              <bdi dir="ltr">{selectedDeviceProduct.stock}</bdi>
              <span>{selectedDeviceProduct.serverUnitName || (lang === 'ar' ? 'قطعة' : 'units')}</span>
            </span>
          </div>
        </div>

        <div className="pos-specs-grid">
          {selectedDeviceProduct.deviceDetails?.brand && (<div className="phone-stat-card">
              <span>{lang === 'ar' ? 'الماركة' : 'Brand'}</span>
              <strong><bdi dir="ltr">{selectedDeviceProduct.deviceDetails.brand}</bdi></strong>
            </div>)}
          {selectedDeviceProduct.deviceDetails?.model && (<div className="phone-stat-card">
              <span>{lang === 'ar' ? 'الموديل' : 'Model'}</span>
              <strong><bdi dir="ltr">{selectedDeviceProduct.deviceDetails.model}</bdi></strong>
            </div>)}
          {selectedDeviceProduct.deviceDetails?.storageGb && (<div className="phone-stat-card">
              <span>{lang === 'ar' ? 'مساحة التخزين' : 'Storage'}</span>
              <strong style={{ color: 'var(--primary, #9bbcff)' }}><bdi dir="ltr">{selectedDeviceProduct.deviceDetails.storageGb} GB</bdi></strong>
            </div>)}
          {selectedDeviceProduct.deviceDetails?.ramGb && (<div className="phone-stat-card">
              <span>{lang === 'ar' ? 'الذاكرة العشوائية' : 'RAM'}</span>
              <strong><bdi dir="ltr">{selectedDeviceProduct.deviceDetails.ramGb} GB</bdi></strong>
            </div>)}
          {selectedDeviceProduct.deviceDetails?.condition && (<div className="phone-stat-card">
              <span>{lang === 'ar' ? 'حالة الجهاز' : 'Condition'}</span>
              <strong style={{ color: selectedDeviceProduct.deviceDetails.condition === 'NEW' ? '#22c55e' : '#f59e0b' }}>
                {selectedDeviceProduct.deviceDetails.condition === 'NEW' ? (lang === 'ar' ? 'جديد بالكرتونة' : 'Brand New') : (lang === 'ar' ? 'كسر زيرو / مستعمل' : 'Pre-Owned')}
              </strong>
            </div>)}
          {selectedDeviceProduct.deviceDetails?.batteryHealth && (<div className="phone-stat-card">
              <span>{lang === 'ar' ? 'صحة البطارية' : 'Battery Health'}</span>
              <strong style={{ color: selectedDeviceProduct.deviceDetails.batteryHealth >= 90 ? '#22c55e' : '#f59e0b' }}>
                <bdi dir="ltr">{selectedDeviceProduct.deviceDetails.batteryHealth}%</bdi> 🔋
              </strong>
            </div>)}
          {selectedDeviceProduct.deviceDetails?.color && (<div className="phone-stat-card">
              <span>{lang === 'ar' ? 'اللون' : 'Color'}</span>
              <strong><bdi>{selectedDeviceProduct.deviceDetails.color}</bdi></strong>
            </div>)}
          {selectedDeviceProduct.deviceDetails?.warrantyMonths != null && (<div className="phone-stat-card">
              <span>{lang === 'ar' ? 'فترة الضمان' : 'Warranty'}</span>
              <strong>{selectedDeviceProduct.deviceDetails.warrantyMonths > 0 ? (lang === 'ar' ? `${selectedDeviceProduct.deviceDetails.warrantyMonths} شهر` : `${selectedDeviceProduct.deviceDetails.warrantyMonths} Months`) : (lang === 'ar' ? 'بدون ضمان مسجل' : 'No recorded warranty')}</strong>
            </div>)}
          {Array.isArray(selectedDeviceProduct.deviceDetails?.attributes) && selectedDeviceProduct.deviceDetails.attributes.map((attr, idx) => (
            <div key={idx} className="phone-stat-card">
              <span>{attr.name}</span>
              <strong><bdi>{attr.value}</bdi></strong>
            </div>
          ))}
        </div>

        {selectedDeviceProduct.deviceDetails?.accessories && (<div style={{ background: 'rgba(244,182,32,0.08)', border: '1px solid rgba(244,182,32,0.25)', padding: '10px 14px', borderRadius: 12, fontSize: 12.5, lineHeight: 1.6 }}>
            <b style={{ color: 'var(--primary)' }}>{lang === 'ar' ? 'المشتملات المرفقة: ' : 'Included in Box: '}</b>
            <span>{selectedDeviceProduct.deviceDetails.accessories}</span>
          </div>)}

        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--muted)' }}>{lang === 'ar' ? 'الباركود والأكواد:' : 'Barcodes & Identifiers:'}</span>
          <div className="ident-box pos-ident-list">
            <span className="pos-ident-chip"><b>SKU</b><bdi dir="ltr">{selectedDeviceProduct.sku}</bdi></span>
            {Array.from(new Set(String(selectedDeviceProduct.barcode || '').split(/\s+/).map(c => c.trim()).filter(c => c && c !== selectedDeviceProduct.sku))).map(code => (
              <span key={code} className="pos-ident-chip"><b>EAN</b><bdi dir="ltr">{code}</bdi></span>
            ))}
            {selectedDeviceProduct.deviceDetails?.serial && <span className="pos-ident-chip"><b>Serial</b><bdi dir="ltr">{selectedDeviceProduct.deviceDetails.serial}</bdi></span>}
            {selectedDeviceProduct.deviceDetails?.imei1 && <span className="pos-ident-chip"><b>IMEI 1</b><bdi dir="ltr">{selectedDeviceProduct.deviceDetails.imei1}</bdi></span>}
            {selectedDeviceProduct.deviceDetails?.imei2 && <span className="pos-ident-chip"><b>IMEI 2</b><bdi dir="ltr">{selectedDeviceProduct.deviceDetails.imei2}</bdi></span>}
          </div>
        </div>
      </div>
      <div className="modal-foot">
        <button type="button" onClick={() => setSelectedDeviceProduct(null)}>{lang === 'ar' ? 'إغلاق' : 'Close'}</button>
        <button type="button" className="primary" disabled={checkoutLocked} onClick={() => {
                add(selectedDeviceProduct);
                setSelectedDeviceProduct(null);
            }}>
          <Plus size={16}/>
          <span>{lang === 'ar' ? 'إضافة إلى السلة' : 'Add to Ticket'}</span>
        </button>
      </div>
    </div>
  </div>, document.body)}
    </div>;
}
