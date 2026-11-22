import type { Actor } from '@/lib/server/auth';
import type { AssistantResponse } from './assistant-types';
import { canViewSales, canViewInventory, canViewShifts } from './assistant-permissions';
import { getSalesReport, getInventoryReport, getShiftsReport } from './assistant-reports';

export async function salesIntent(queryText: string, actor?: Actor | null): Promise<AssistantResponse | null> {
  // Intent: Sales & Revenue Reports - RBAC Protected
  if (
    queryText.includes('مبيعات') ||
    queryText.includes('ارباح') ||
    queryText.includes('أرباح') ||
    queryText.includes('دخل') ||
    queryText.includes('فواتير') ||
    queryText.includes('فاتورة') ||
    queryText.includes('ايرادات') ||
    queryText.includes('إيرادات') ||
    queryText.includes('ايراد') ||
    queryText.includes('إيراد') ||
    queryText.includes('تقرير اليوم') ||
    queryText.includes('تقرير الشهر') ||
    queryText.includes('البيع') ||
    queryText.includes('فلوس')
  ) {
    if (!canViewSales(actor)) {
      return {
        reply: !actor
          ? `🔒 **تنبيه أمني:** بيانات وتقارير المبيعات والأرباح المالية سرية ومحمية.\n\n` +
            `أنت غير مسجل الدخول حالياً. يرجى **تسجيل الدخول** بحساب موظف مصرح له لعرض هذه التقارير.`
          : `🚫 **غير مصرح لك:** حسابك الحالي (${actor?.displayName || ''}) لا يمتلك صلاحية استعراض تقارير المبيعات أو الأرباح المالية.\n\n` +
            `يرجى التواصل مع مسؤول النظام لمنحك صلاحية [المبيعات والتقارير].`,
        suggestedActions: !actor
          ? ['🔐 تسجيل الدخول للنظام', '📝 تقديم شكوى جديدة', '🎫 استعلام عن شكوى']
          : ['📝 تقديم شكوى جديدة', '🎫 استعلام عن شكوى'],
      };
    }

    const sales = await getSalesReport(actor);
    const topList = sales.topProducts.map((p, i) => `${i + 1}. **${p.name}** [${p.code}] (الكمية: ${p.qty} ${p.unit} — الإجمالي: ${p.revenue.toLocaleString()} ج.م)`).join('\n');
    const paymentList = sales.paymentMethods.map(m => `• ${m.method}: ${m.total.toLocaleString()} ج.م`).join('\n');

    return {
      reply: `📊 **تقرير المبيعات المباشر (${actor?.displayName || ''}):**\n\n` +
             `🗓️ **مبيعات اليوم:**\n` +
             `• عدد الفواتير: **${sales.today.count} فاتورة**\n` +
             `• إجمالي المبيعات: **${sales.today.total.toLocaleString()} ج.م**\n` +
             `• الضرائب: ${sales.today.tax.toLocaleString()} ج.م | الخصومات: ${sales.today.discount.toLocaleString()} ج.م\n\n` +
             `📈 **مبيعات الشهر الحالي:**\n` +
             `• إجمالي الفواتير: **${sales.month.count}** | الإيراد الكلي: **${sales.month.total.toLocaleString()} ج.م**\n\n` +
             (topList ? `🏆 **أعلى كميات البيع حسب الصنف ووحدة البيع — آخر 7 أيام:**\n${topList}\n\n` : '') +
             (paymentList ? `💳 **طرق الدفع المستخدمة اليوم:**\n${paymentList}` : ''),
      data: { type: 'sales_report', sales },
      suggestedActions: [
        ...(canViewInventory(actor) ? ['📦 تقرير المخزون والنواقص'] : []),
        ...(canViewShifts(actor) ? ['💼 حالة الورديات'] : []),
        'الاستعلام عن شكوى',
      ],
    };
  }

  return null;
}

export async function inventoryIntent(queryText: string, actor?: Actor | null): Promise<AssistantResponse | null> {
  // Intent: Inventory & Stock - RBAC Protected
  if (
    queryText.includes('مخزون') ||
    queryText.includes('بضاعة') ||
    queryText.includes('بضاعه') ||
    queryText.includes('نواقص') ||
    queryText.includes('كميات') ||
    queryText.includes('منتجات') ||
    queryText.includes('أصناف') ||
    queryText.includes('اصناف') ||
    queryText.includes('مخزن') ||
    queryText.includes('مخازن')
  ) {
    if (!canViewInventory(actor)) {
      return {
        reply: !actor
          ? `🔒 **تنبيه أمني:** أرصدة وتقارير المخزون تتطلب **تسجيل الدخول** بحساب مصرح له أولاً.`
          : `🚫 **غير مصرح لك:** حسابك الحالي (${actor?.displayName || ''}) لا يمتلك صلاحية استعراض المخزون أو المنتجات.`,
        suggestedActions: !actor
          ? ['🔐 تسجيل الدخول للنظام', '📝 تقديم شكوى']
          : ['📝 تقديم شكوى'],
      };
    }

    const inv = await getInventoryReport(actor);
    const lowList = inv.lowStock.length > 0
      ? inv.lowStock.map(item => `⚠️ **${item.name}** (المتوفر: **${item.quantity}** | حد الطلب: ${item.minStock} — ${item.warehouse})`).join('\n')
      : '✅ ممتاز! لا توجد أصناف تحت حد الطلب حالياً.';

    return {
      reply: `📦 **تقرير المخزون والمنتجات (${actor?.displayName || ''}):**\n\n` +
             `• إجمالي المنتجات المسجلة: **${inv.totalProducts} صنف**\n` +
             `• عدد المخازن النشطة: **${inv.totalWarehouses}**\n\n` +
             `🔍 **الأصناف التي أوشكت على النفاد (حتى 10 أصناف، حسب المتاح بعد الحجز في نطاق الفرع):**\n${lowList}`,
      data: { type: 'inventory_report', inventory: inv },
      suggestedActions: [
        ...(canViewSales(actor) ? ['📊 تقرير المبيعات'] : []),
        ...(canViewShifts(actor) ? ['💼 حالة الورديات'] : []),
        'تقديم شكوى عن المخزون',
      ],
    };
  }

  return null;
}

export async function shiftsIntent(queryText: string, actor?: Actor | null): Promise<AssistantResponse | null> {
  // Intent: Shifts & Cash - RBAC Protected
  if (
    queryText.includes('وردية') ||
    queryText.includes('ورديات') ||
    queryText.includes('شيفت') ||
    queryText.includes('شفت') ||
    queryText.includes('كاشير') ||
    queryText.includes('كاش') ||
    queryText.includes('درج') ||
    queryText.includes('خزينة') ||
    queryText.includes('خزينه') ||
    queryText.includes('نقدية') ||
    queryText.includes('نقديه')
  ) {
    if (!canViewShifts(actor)) {
      return {
        reply: !actor
          ? `🔒 **تنبيه أمني:** بيانات الورديات والخزائن النقدية سرية ومحمية، وتتطلب تسجيل الدخول بحساب كاشير أو مدير.`
          : `🚫 **غير مصرح لك:** حسابك الحالي (${actor?.displayName || ''}) لا يمتلك صلاحية استعراض الورديات أو الخزائن.`,
        suggestedActions: !actor
          ? ['🔐 تسجيل الدخول للنظام', '📝 تقديم شكوى']
          : ['📝 تقديم شكوى'],
      };
    }

    const shifts = await getShiftsReport(actor);
    const shiftsList = shifts.length > 0
      ? shifts.map(s => `• كاشير: **${s.cashier}** | الفرع: **${s.branch}** | العهدة الافتتاحية: **${s.openingCash.toLocaleString()} ج.م** (بدأت: ${new Date(s.openedAt).toLocaleTimeString('ar-EG', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit' })})`).join('\n')
      : 'لا توجد ورديات مفتوحة حالياً في النظام.';

    return {
      reply: `💼 **حالة الورديات والخزينة الآن (${actor?.displayName || ''}):**\n\n` +
             `عدد الورديات المفتوحة: **${shifts[0]?.totalCount ?? 0}**\n` +
             (shifts.length < (shifts[0]?.totalCount ?? 0) ? `المعروض أحدث ${shifts.length} ورديات ضمن نطاق صلاحياتك.\n\n` : '\n') +
             `${shiftsList}`,
      data: { type: 'shifts_report', shifts },
      suggestedActions: [
        ...(canViewSales(actor) ? ['📊 تقرير المبيعات اليوم'] : []),
        ...(canViewInventory(actor) ? ['📦 حالة المخزون'] : []),
        'الرئيسية',
      ],
    };
  }

  return null;
}

