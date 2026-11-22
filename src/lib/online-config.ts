export const onlinePermissions = ['online.view','online.create','online.import','online.prepare','online.dispatch','online.deliver','online.return','online.finance','online.couriers','online.print'] as const;
export const onlineStatusLabels: Record<string, [string, string]> = {
 DRAFT:['جديد','New'],CONFIRMED:['مؤكد ومحجوز','Confirmed'],PREPARED:['جاهز','Prepared'],ASSIGNED:['مسند لمندوب','Assigned'],
 OUT_FOR_DELIVERY:['قيد التوصيل','Out for delivery'],DELIVERED:['تم التسليم','Delivered'],RETURN_PENDING:['مرتجع منتظر','Return pending'],RETURNED:['تم استلام المرتجع','Returned'],CANCELLED:['ملغي','Cancelled'],
};
export const onlinePages = [
 {id:'online-dashboard',ar:'لوحة الأونلاين',en:'Online overview',permission:'online.view'},
 {id:'online-new',ar:'إنشاء طلب جديد',en:'New order',permission:'online.create'},
 {id:'online-import',ar:'إضافة أوردرات Excel / CSV',en:'Import orders',permission:'online.import'},
 {id:'online-exchange',ar:'إنشاء طلب استبدال',en:'Exchange order',permission:'online.return'},
 {id:'online-pickup',ar:'طلبات البيك أب',en:'Pickup requests',permission:'online.view'},
 {id:'online-confirmed',ar:'طلبات مؤكدة',en:'Confirmed orders',permission:'online.prepare'},
 {id:'online-prepare',ar:'تحضير منتجات الطلبات',en:'Prepare orders',permission:'online.prepare'},
 {id:'online-dispatch',ar:'تسليم الطلبات للمندوب',en:'Assign courier',permission:'online.dispatch'},
 {id:'online-barcode',ar:'تسليم وتفعيل بالباركود',en:'Barcode operations',permission:'online.dispatch'},
 {id:'online-unassign',ar:'إلغاء تسليم المندوب',en:'Cancel assignment',permission:'online.dispatch'},
 {id:'online-print',ar:'طباعة أوردرات المندوبين',en:'Courier manifests',permission:'online.print'},
 {id:'online-delivery',ar:'طلبات قيد التوصيل',en:'Delivery orders',permission:'online.deliver'},
 {id:'online-couriers',ar:'إدارة المندوبين',en:'Couriers',permission:'online.couriers'},
 {id:'online-advance',ar:'دفعة مقدمة للمندوب',en:'Courier advance',permission:'online.finance'},
 {id:'online-collect',ar:'استلام نقدية من المندوب',en:'Collect courier cash',permission:'online.finance'},
 {id:'online-settle',ar:'تسويات وخصومات المندوبين',en:'Courier settlements',permission:'online.finance'},
 {id:'online-returns',ar:'استلام المرتجعات من المندوب',en:'Receive returns',permission:'online.return'},
 {id:'online-returned',ar:'مرتجعات تم استلامها',en:'Received returns',permission:'online.view'},
 {id:'online-treasury',ar:'تفاصيل الخزينة وعهد المندوبين',en:'Cash and courier ledger',permission:'online.finance'},
 {id:'online-stock',ar:'مخزون الطلبات',en:'Order stock',permission:'online.view'},
] as const;
export function canOpenOnline(permissions: readonly string[]) { return permissions.includes('system.admin') || permissions.includes('online.view'); }
