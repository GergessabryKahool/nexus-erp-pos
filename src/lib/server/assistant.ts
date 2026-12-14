import type { Actor } from '@/lib/server/auth';
import type { AssistantChatRequest, AssistantResponse } from './assistant-types';
import { canViewSales, canViewInventory, canViewShifts } from './assistant-permissions';
import { getLiveSystemStats } from './assistant-reports';
import { salesIntent, inventoryIntent, shiftsIntent } from './assistant-report-intents';
import { queryComplaintStatus, createComplaintTicket } from './assistant-support';
import { generalAssistantReply, assistantProviderConfigured } from './assistant-provider';
import { parseAssistantChat } from './assistant-input';
import { hasPermission, supportPermissions } from './support';
import { supportCategories, supportPriorities } from '@/lib/domain/support';
export * from './assistant-types';
export * from './assistant-permissions';
export * from './assistant-reports';
export * from './assistant-support';

export async function assistantStatusPayload(actor?: Actor | null) {
  const canSales = canViewSales(actor), canInventory = canViewInventory(actor), canShifts = canViewShifts(actor);
  const canSupport = Boolean(actor && supportPermissions.some(permission => hasPermission(actor, permission)));
  const stats = canSales || canInventory || canShifts || canSupport ? await getLiveSystemStats(actor) : null;
  return {
    status: 'ready' as const,
    hasGeminiKey: Boolean(actor) && assistantProviderConfigured(),
    actor: actor ? { ...actor, canSales, canInventory, canShifts } : null,
    stats,
    categories: supportCategories,
    priorities: supportPriorities,
  };
}

/**
 * Natural language intent classifier and response generator for Built-in Engine
 */
export async function handleAssistantQuery(
  request: AssistantChatRequest,
  actor?: Actor | null
): Promise<AssistantResponse> {
  request = parseAssistantChat({ ...request });
  const queryText = request.message.trim().toLowerCase();

  // An explicit complaint command takes priority over words or ticket references
  // in its free-form description. Keep the same validation and authorization.
  if (queryText.startsWith('شكوى:') || queryText.startsWith('شكوي:')) {
    if (!actor || !hasPermission(actor, 'support.create')) return { reply: 'تقديم شكوى يتطلب تسجيل الدخول بحساب له صلاحية إنشاء تذاكر الدعم.', suggestedActions: ['تسجيل الدخول للنظام'] };
    const rawContent = request.message.slice(5).trim();
    const parts = rawContent.split(/[-–—]/);
    const subject = (parts[0] || 'شكوى جديدة').trim();
    const description = (parts.slice(1).join(' - ') || rawContent).trim();

    if (description.length < 10) {
      return {
        reply: `يرجى كتابة تفاصيل المشكلة بوضوح (10 أحرف على الأقل) حتى يتمكن فريق الدعم من مساعدتك.`,
        suggestedActions: ['تقديم شكوى جديدة'],
      };
    }

    const created = await createComplaintTicket({
      subject: subject.slice(0, 150),
      category: 'GENERAL',
      priority: 'NORMAL',
      description,
    }, actor);

    return {
      reply: `✅ **تم تسجيل شكواك بنجاح!**\n\n` +
             `• **رقم التذكرة:** **${created.reference}**\n` +
             `• **الموضوع:** ${created.subject}\n` +
             `• **الحالة:** ${created.statusArabic}\n\n` +
             `احتفظ برقم التذكرة (**${created.reference}**) للاستعلام عن حالتها في أي وقت عبر هذا الشات بوت.`,
      data: { type: 'ticket_created', ticket: created },
      suggestedActions: [`استعلام عن الشكوى ${created.reference}`, 'الرئيسية'],
    };
  }

  // Check if a ticket number is mentioned (e.g. "شكوى رقم 5" or "SR-000005" or "استعلام عن 12")
  const ticketMatch = queryText.match(/(?:شكوى|شكوي|تذكرة|طلب|sr-?)\s*(?:رقم\s*)?#?([0-9]{1,8})/i) ||
                      queryText.match(/sr-([0-9]{6})/i);

  if (ticketMatch && Number(ticketMatch[1]) > 0 && (queryText.includes('شكوى') || queryText.includes('شكوي') || queryText.includes('تذكرة') || queryText.includes('استعلام') || queryText.includes('حالة') || queryText.includes('رقم'))) {
    if (!actor || !supportPermissions.some(permission => hasPermission(actor, permission))) {
      return { reply: 'متابعة تذاكر الدعم تتطلب تسجيل الدخول بحساب له صلاحية الدعم.', suggestedActions: ['تسجيل الدخول للنظام'] };
    }
    const ticketId = ticketMatch[1];
    const ticket = await queryComplaintStatus(ticketId, actor);
    if (ticket) {
      return {
        reply: `📌 **بيانات الشكوى [${ticket.reference}]:**\n\n` +
               `• **الموضوع:** ${ticket.subject}\n` +
               `• **الحالة الحالية:** **${ticket.statusArabic}**\n` +
               `• **التصنيف:** ${ticket.categoryArabic} (أولوية: ${ticket.priorityArabic})\n` +
               `• **الفرع:** ${ticket.branchName}\n` +
               `• **تاريخ الإنشاء:** ${new Date(ticket.createdAt).toLocaleDateString('ar-EG', { timeZone: 'Africa/Cairo', dateStyle: 'full' })}\n` +
               `• **المسؤول:** ${ticket.assigneeName}\n\n` +
               `📝 **تفاصيل الشكوى:**\n${ticket.description}\n\n` +
               (ticket.messages.length > 1 ? `💬 **آخر الردود:**\n` + ticket.messages.slice(-2).map(m => `- **${m.author}:** ${m.message}`).join('\n') : ''),
        data: { type: 'ticket_found', ticket },
        suggestedActions: ['تقديم شكوى جديدة', 'تقرير مبيعات اليوم', 'حالة المخزون'],
      };
    } else {
      return {
        reply: `عذراً، لم أتمكن من العثور على شكوى برقم **${ticketMatch[0]}**. يرجى التأكد من الرقم (مثال: SR-000001 أو رقم 1).`,
        suggestedActions: ['تقديم شكوى جديدة', 'عرض آخر الشكاوى', 'الرئيسية'],
      };
    }
  }

  for (const handler of [salesIntent, inventoryIntent, shiftsIntent]) {
    const response = await handler(queryText, actor);
    if (response) return response;
  }

  // Intent: File a complaint
  if (queryText.includes('عمل شكوى') || queryText.includes('تقديم شكوى') || queryText.includes('عايز اشتكي') || queryText.includes('عندي مشكلة') || queryText.includes('تسجيل شكوى')) {
    if (!actor || !hasPermission(actor, 'support.create')) return { reply: 'تقديم شكوى يتطلب تسجيل الدخول بحساب له صلاحية إنشاء تذاكر الدعم.', suggestedActions: ['تسجيل الدخول للنظام'] };
    return {
      reply: `أهلاً بك! يمكنك تقديم شكوى فوراً من هنا مباشرة، وسيقوم فريق الدعم بمتابعتها وحلها بأسرع وقت.\n\n` +
             `اضغط على زر **"تقديم شكوى جديدة"** بالأسفل لملء نموذج الشكوى، أو اكتب لي المشكلة بالصيغة:\n` +
             `*"شكوى: [عنوان المشكلة] - [التفاصيل]"* وسأقوم بتسجيلها لك فوراً.`,
      suggestedActions: ['📝 فتح نموذج الشكوى', '🔍 الاستعلام عن شكوى سابقة'],
      data: { type: 'action_create_complaint' },
    };
  }

  // Intent: Casual Greetings & Friendly Chit-Chat
  const isGreeting = /^(ازيك|ازيك؟|عامل ايه|عامل ايه؟|صباح الخير|مساء الخير|السلام عليكم|سلام عليكم|مرحبا|أهلا|اهلا|هاي|الو|هلو|يا باشا|يا غالي|حبيبي)/i.test(queryText);
  if (isGreeting) {
    if (!actor) {
      return {
        reply: `أهلاً وسهلاً بيك يا فندم! 🌟 نهارك سعيد، أنا المساعد الذكي للنظام.\n\nأنا هنا لمساعدتك في الاستفسارات العامة وتقديم ومتابعة الشكاوى والدعم الفني. للاطلاع على تقارير العمل والمبيعات، يرجى **تسجيل الدخول** بحسابك أولاً.`,
        suggestedActions: ['🔐 تسجيل الدخول للنظام', '📝 تقديم شكوى جديدة', '🎫 استعلام عن حالة شكوى'],
      };
    }

    const allowSales = canViewSales(actor);
    const stats = allowSales ? await getLiveSystemStats(actor) : null;
    const greetingReplies = [
      `أهلاً وسهلاً بيك يا أستاذ ${actor.displayName}! 🌟 نهارك سعيد، أنا مساعدك الذكي وموجود دايماً في خدمتك.\n\n` +
      (allowSales && stats ? `المبيعات النهاردة مسجلة **${stats.salesToday.total.toLocaleString()} ج.م**، تحب نشوف تقرير المبيعات بالتفصيل؟` : `أنا جاهز لمساعدتك في أي استفسارات أو تقارير مصرح لك بها.`),
      `يا هلا بيك يا ${actor.displayName}! منور السيستم 😊، كل حاجة ماشية تمام ومستعد أساعدك فوراً. قول لي تحب نبدأ بإيه؟`,
      `وعليكم السلام ورحمة الله وبركاته! مرحباً بيك يا ${actor.displayName}. أنا هنا عشان أسهل عليك متابعة شغلك في أي وقت.`,
    ];
    const pickedReply = greetingReplies[Math.floor(Math.random() * greetingReplies.length)];
    return {
      reply: pickedReply,
      suggestedActions: [
        ...(allowSales ? ['📊 تقرير مبيعات اليوم'] : []),
        ...(canViewInventory(actor) ? ['📦 فحص النواقص في المخزون'] : []),
        ...(canViewShifts(actor) ? ['💼 الورديات المفتوحة'] : []),
        '📝 تقديم شكوى جديدة',
      ],
    };
  }

  // Intent: Identity / Who are you
  if (queryText.includes('مين انت') || queryText.includes('بتعمل ايه') || queryText.includes('تقدر تعمل ايه') || queryText.includes('وظيفتك ايه') || queryText.includes('عرفني بنفسك')) {
    if (!actor) {
      return {
        reply: `أنا **المساعد الذكي لنظام نقاط البيع** 🤖✨\n\n` +
               `أنا هنا لمساعدتك في:\n` +
               `1. 🔐 **إرشادات تسجيل الدخول:** مساعدتك للوصول لحسابك أو استعادة كلمة المرور.\n` +
               `2. 📝 **تقديم الشكاوى:** متاح بعد تسجيل الدخول بحساب له صلاحية الدعم.\n` +
               `3. 🎫 **متابعة التذاكر:** متاحة بعد تسجيل الدخول وبحسب صلاحيات حسابك.\n\n` +
               `🔒 **ملاحظة أمنية:** تقارير المبيعات، المخزون، والورديات سرية ومحمية ولا تظهر إلا للموظفين المصرح لهم بعد تسجيل الدخول.`,
        suggestedActions: ['🔐 تسجيل الدخول للنظام', '📝 تقديم شكوى جديدة', '🎫 استعلام عن حالة شكوى'],
      };
    }

    const allowSales = canViewSales(actor);
    const allowInventory = canViewInventory(actor);
    const allowShifts = canViewShifts(actor);

    return {
      reply: `أنا **مساعدك الذكي** 🤖، ومساعدك الشخصي لإدارة كل تفاصيل الموقع:\n\n` +
             (allowSales ? `1. 📊 **التقارير والمبيعات:** تقدر تسألني بالبلدي عن مبيعات النهاردة أو الشهر، الأصناف اللي بتتباع أكتر، وطرق الدفع.\n` : '') +
             (allowInventory ? `2. 📦 **المخزون والنواقص:** بنبهك أول بأول عن أي صنف قارب يخلص ومحتاج طلبية جديدة.\n` : '') +
             (allowShifts ? `3. 💼 **الورديات والخزائن:** بعرفك مين الكاشير الشغال دلوقتي، فتح إمتى، وفلوس الدرج كام.\n` : '') +
             `4. 🎫 **إدارة الشكاوى:** تقدر تملي لي أي مشكلة وأسجلها في تذكرة دعم فوري، أو تسألني عن تذكرة سابقة برقمها وأجيب لك حالتها ومين بيحلها.\n\n` +
             `تكلم معايا براحتك زي ما تحب، أنا فاهمك وسريع معاك! ✨`,
      suggestedActions: [
        ...(allowSales ? ['📊 وريني مبيعات اليوم'] : []),
        ...(allowInventory ? ['📦 في بضاعة ناقصة؟'] : []),
        ...(allowShifts ? ['💼 مين شغال دلوقتي؟'] : []),
        '🎫 استعلام عن شكوى',
      ],
    };
  }

  // Intent: Thanks & Appreciation
  if (queryText.includes('شكرا') || queryText.includes('شكراً') || queryText.includes('تسلم') || queryText.includes('الله يخليك') || queryText.includes('يعطيك العافية') || queryText.includes('تمام كده') || queryText.includes('عاش')) {
    return {
      reply: `العفو يا فندم، تسلم وكلك ذوق! ❤️ سعيد جداً إني قدرت أساعدك. لو احتجت أي استعلام أو خدمة في أي وقت، أنا هنا دايماً. بالتوفيق وربنا يبارك! 🚀`,
      suggestedActions: !actor
        ? ['🔐 تسجيل الدخول للنظام', '📝 تقديم شكوى جديدة', '🎫 استعلام عن شكوى']
        : [
            ...(canViewSales(actor) ? ['📊 مبيعات اليوم'] : []),
            ...(canViewInventory(actor) ? ['📦 المخزون'] : []),
            'الرئيسية',
          ],
    };
  }

  const providerReply = actor ? await generalAssistantReply(request) : null;
  if (providerReply) return { reply: providerReply, suggestedActions: ['الرئيسية'] };

  // Default intelligent assistant response
  if (!actor) {
    return {
      reply: `أهلاً بك يا فندم! 🤖✨\n\n` +
             `أنا المساعد الذكي للنظام، وجاهز للإجابة عن استفساراتك العامة ومساعدتك في تسجيل ومتابعة الشكاوى والدعم الفني.\n\n` +
             `🔒 **تنبيه أمني:** للاطلاع على تقارير المبيعات الحية، وأرصدة المخزون، والورديات، يرجى **تسجيل الدخول** بحسابك المصرح له أولاً.`,
      suggestedActions: [
        '🔐 تسجيل الدخول للنظام',
        '📝 تقديم شكوى جديدة',
        '🎫 استعلام عن حالة شكوى',
      ],
    };
  }

  const allowSales = canViewSales(actor);
  const allowInventory = canViewInventory(actor);
  const allowShifts = canViewShifts(actor);
  const stats = await getLiveSystemStats(actor);

  const statLines: string[] = [];
  if (allowSales) {
    statLines.push(`• 💰 مبيعات اليوم: **${stats.salesToday.total.toLocaleString()} ج.م** (إجمالي الشهر: **${stats.salesMonth.total.toLocaleString()} ج.م**)`);
  }
  if (allowInventory) {
    statLines.push(`• 📦 أصناف تحت حد الأمان: **${stats.lowStockCount} صنف** من أصل ${stats.totalProductsCount} صنف مسجل`);
  }
  if (allowShifts) {
    statLines.push(`• 💼 ورديات مفتوحة الآن: **${stats.openShiftsCount} وردية**`);
  }
  statLines.push(`• 🎫 شكاوى وتذاكر قيد المتابعة: **${stats.openTicketsCount} تذكرة**`);

  return {
    reply: `أنا سامعك وفاهمك يا أستاذ ${actor.displayName}! 🤖✨\n\n` +
           `الموقع شغال بكفاءة، وأرقامك المصرح بها حالياً:\n` +
           statLines.join('\n') +
           `\n\nتقدر تسألني بأسلوبك العادي تماماً عن أي حاجة، أو تضغط على أي اختيار سريع هنا:`,
    suggestedActions: [
      ...(allowSales ? ['📊 تقرير مبيعات اليوم'] : []),
      ...(allowInventory ? ['📦 النواقص والمخزون'] : []),
      ...(allowShifts ? ['💼 الورديات المفتوحة'] : []),
      '🎫 استعلام عن شكوى',
      '📝 تقديم شكوى جديدة',
    ],
  };
}
