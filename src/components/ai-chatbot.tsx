'use client';

import React, { useState, useEffect, useRef, FormEvent } from 'react';
import { serverApi } from '@/lib/client-api';
import { assistantSupportAccess } from '@/lib/client/assistant-access';
import { useDialogAccessibility } from '@/lib/client/use-dialog-accessibility';
import {
  Sparkles,
  MessageSquare,
  X,
  Send,
  BarChart3,
  Search,
  PlusCircle,
  Minimize2,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  Package,
  Layers,
  ArrowRight,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Copy,
  Check,
} from 'lucide-react';

interface ChatMessage {
  id: string;
  sender: 'user' | 'assistant';
  text: string;
  timestamp: string;
  data?: unknown;
  suggestedActions?: string[];
}

interface ActorInfo {
  id: string;
  displayName: string;
  username: string;
  branchId: string | null;
  permissions: string[];
  canSales: boolean;
  canInventory: boolean;
  canShifts: boolean;
}

interface TicketInfo {
  reference: string; subject: string; status: string; statusArabic: string;
  branchName: string; categoryArabic: string; priorityArabic: string; assigneeName: string;
  createdAt: string; description: string;
  messages?: { author: string; createdAt: string; message: string }[];
}

interface SpeechRecognitionInstance {
  lang: string; continuous: boolean; interimResults: boolean;
  onstart: (() => void) | null; onerror: (() => void) | null; onend: (() => void) | null;
  onresult: ((event: { results: { [index: number]: { [index: number]: { transcript: string } } } }) => void) | null;
  start(): void; stop(): void; abort(): void;
}
type VoiceWindow = Window & {
  SpeechRecognition?: new () => SpeechRecognitionInstance;
  webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
  webkitAudioContext?: typeof AudioContext;
};
type AssistantStatus = { stats?: { branches?: { id: string; name: string }[] }; hasGeminiKey?: boolean; actor?: ActorInfo | null };

export default function AiChatbot({ initialOpen = false }: { initialOpen?: boolean }) {
  const [isOpen, setIsOpen] = useState(initialOpen);
  const [activeTab, setActiveTab] = useState<'chat' | 'query_ticket' | 'create_ticket' | 'quick_reports'>('chat');
  const [inputMessage, setInputMessage] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [branches, setBranches] = useState<Array<{ id: string; name: string }>>([]);
  const [hasGeminiKey, setHasGeminiKey] = useState<boolean>(false);
  const [actor, setActor] = useState<ActorInfo | null>(null);
  const { canQuery: canQueryTickets, canCreate: canCreateTickets } = assistantSupportAccess(actor?.permissions || []);
  const [systemName, setSystemName] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      const stored = (localStorage.getItem('gerges_system_name') || '').trim();
      return !stored || /^(zain(\s+pos)?|زين)$/i.test(stored) ? 'نيكسوس' : stored;
    }
    return 'نيكسوس';
  });

  // Audio & Voice States
  const [isListening, setIsListening] = useState(false);
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Ticket Lookup State
  const [ticketSearchInput, setTicketSearchInput] = useState('');
  const [ticketResult, setTicketResult] = useState<TicketInfo | null>(null);
  const [ticketLoading, setTicketLoading] = useState(false);
  const [ticketError, setTicketError] = useState('');

  // Ticket Creation Form State
  const [newSubject, setNewSubject] = useState('');
  const [newCategory, setNewCategory] = useState('GENERAL');
  const [newPriority, setNewPriority] = useState('NORMAL');
  const [newBranchId, setNewBranchId] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [newContactName, setNewContactName] = useState('');
  const [newContactPhone, setNewContactPhone] = useState('');
  const [createLoading, setCreateLoading] = useState(false);
  const [createSuccess, setCreateSuccess] = useState('');
  const [createError, setCreateError] = useState('');

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const dialogRef = useDialogAccessibility(isOpen, () => setIsOpen(false));
  const speechRecognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const sessionRequest = useRef<AbortController | null>(null);

  // Play subtle web audio chime
  const playChime = (type: 'send' | 'receive') => {
    try {
      const AudioCtx = window.AudioContext || (window as VoiceWindow).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      if (type === 'send') {
        osc.frequency.setValueAtTime(520, ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(780, ctx.currentTime + 0.12);
      } else {
        osc.frequency.setValueAtTime(680, ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.18);
      }
      gain.gain.setValueAtTime(0.06, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.2);
      osc.start();
      osc.stop(ctx.currentTime + 0.2);
      osc.onended = () => { void ctx.close(); };
    } catch {}
  };

  // Scroll to bottom
  const scrollToBottom = () => {
    const reduce = (window.matchMedia('(prefers-reduced-motion: reduce)').matches && !document.documentElement.classList.contains('motion-override')) || document.documentElement.classList.contains('no-animations');
    messagesEndRef.current?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'nearest' });
  };

  useEffect(() => {
    if (isOpen) {
      scrollToBottom();
    }
  }, [messages, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    return () => {
      speechRecognitionRef.current?.abort();
      window.speechSynthesis?.cancel();
      requestAnimationFrame(() => { if (document.activeElement === document.body) document.querySelector<HTMLButtonElement>('.ai-chatbot-fab')?.focus(); });
    };
  }, [isOpen]);

  // Initial greeting and status check
  useEffect(() => {
    const refreshSession = (keepOpen = false) => {
      sessionRequest.current?.abort();
      const controller = new AbortController();
      sessionRequest.current = controller;
      speechRecognitionRef.current?.abort();
      speechRecognitionRef.current = null;
      if ('speechSynthesis' in window) window.speechSynthesis.cancel();
      setActor(null); setBranches([]); setMessages([]); setHasGeminiKey(false);
      setInputMessage(''); setTicketSearchInput(''); setTicketResult(null); setTicketError('');
      setNewSubject(''); setNewDescription(''); setNewContactName(''); setNewContactPhone(''); setNewBranchId('');
      setNewCategory('GENERAL'); setNewPriority('NORMAL'); setCreateSuccess(''); setCreateError('');
      setLoading(false); setTicketLoading(false); setCreateLoading(false);
      setIsListening(false); setSpeakingMsgId(null); setCopiedId(null); setActiveTab('chat'); if (!keepOpen) setIsOpen(false);
      void serverApi<AssistantStatus>('/api/assistant', { signal: controller.signal })
      .then(data => {
        if (controller.signal.aborted) return;
        if (data.stats?.branches) {
          setBranches(data.stats.branches);
        }
        setHasGeminiKey(Boolean(data.hasGeminiKey));

        const storedSysName = (typeof window !== 'undefined' && localStorage.getItem('gerges_system_name')) || '';
        const currentSysName = !storedSysName.trim() || /^(zain(\s+pos)?|زين)$/i.test(storedSysName.trim()) ? (systemName || 'نيكسوس') : storedSysName.trim();
        const currentActor: ActorInfo | null = data.actor || null;
        setActor(currentActor);

        if (!currentActor) {
          // Visitor Mode - Strict RBAC, zero sales exposure
          const welcomeText =
            `أهلاً وسهلاً بك يا فندم! 🌟 أنا **المساعد الذكي لنظام ${currentSysName}**.\n\n` +
            `أنا هنا للإجابة عن الاستفسارات العامة وشرح طريقة تسجيل الدخول. تقديم الشكاوى ومتابعتها يحتاجان حساباً مسجلاً وصلاحيات دعم مناسبة.\n\n` +
            `🔒 **تنبيه أمني:** تقارير المبيعات، المخزون، والورديات سرية ومحمية، وتتطلب **تسجيل الدخول** بحساب موظف مصرح له أولاً.\n\n` +
            `أي وقت حابب تسمعني بصوت اضغط على 🔊 جنب الرد، أو اضغط على المايك 🎙️ واتكلم بصوتك!`;

          setMessages([
            {
              id: 'welcome-visitor',
              sender: 'assistant',
              text: welcomeText,
              timestamp: new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' }),
              suggestedActions: [
                '🔐 كيفية تسجيل الدخول للنظام؟',
                'كيف أطلب صلاحيات الدعم من مسؤول النظام؟',
              ],
            },
          ]);
        } else {
          // Authenticated User Mode - Dynamic Permissions
          const allowSales = Boolean(currentActor.canSales);
          const allowInventory = Boolean(currentActor.canInventory);
          const allowShifts = Boolean(currentActor.canShifts);
          const ticketAccess = assistantSupportAccess(currentActor.permissions);

          const welcomeSections: string[] = [];
          if (allowSales) welcomeSections.push(`• 📊 **المبيعات:** "البيع عامل إيه النهاردة؟" أو "تقرير الشهر".`);
          if (allowInventory) welcomeSections.push(`• 📦 **المخزون:** "في بضاعة ناقصة؟" أو "أصناف أوشكت تخلص".`);
          if (allowShifts) welcomeSections.push(`• 💼 **الورديات والخزائن:** "مين شغال كاشير دلوقتي؟" أو "رصيد الخزنة".`);
          if (ticketAccess.canQuery) welcomeSections.push(`• 🎫 **الشكاوى والدعم:** متابعة الشكاوى المسموح بها لحسابك.`);

          const welcomeText =
            `أهلاً وسهلاً بك يا أستاذ **${currentActor.displayName}**! 🌟 أنا **المساعد الذكي لنظام ${currentSysName}**.\n\n` +
            `تقدر تتكلم معايا عادي بالبلدي أو بالفصحى، وأنا هجاوبك على أي استفسار أو تقرير مصرح لك به:\n\n` +
            welcomeSections.join('\n') +
            `\n\nأي وقت حابب تسمعني بصوت اضغط على 🔊 جنب الرد، أو اضغط على المايك 🎙️ واتكلم بصوتك!`;

          const suggestedActions: string[] = [
            ...(allowSales ? ['📊 إيه أخبار المبيعات النهاردة؟'] : []),
            ...(allowInventory ? ['📦 في أي بضاعة ناقصة في المخزن؟'] : []),
            ...(allowShifts ? ['💼 مين الكاشير الشغال دلوقتي؟'] : []),
            ...(ticketAccess.canCreate ? ['📝 عايز أعمل شكوى جديدة'] : []),
            ...(ticketAccess.canQuery ? ['🎫 استعلام عن حالة شكوى'] : []),
          ];

          setMessages([
            {
              id: 'welcome-authenticated',
              sender: 'assistant',
              text: welcomeText,
              timestamp: new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' }),
              suggestedActions,
            },
          ]);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setMessages([{ id: 'assistant-unavailable', sender: 'assistant', text: 'تعذر تجهيز المساعد. أعد تحميل الصفحة للمحاولة مرة أخرى.', timestamp: new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' }) }]);
      });
    };
    const onSessionChange = () => refreshSession();
    refreshSession(true);
    window.addEventListener('gerges-session-changed', onSessionChange);
    return () => {
      window.removeEventListener('gerges-session-changed', onSessionChange);
      sessionRequest.current?.abort();
      speechRecognitionRef.current?.abort();
      if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    };
  }, []);

  // Voice Speech-to-Text (Microphone)
  const toggleVoiceInput = () => {
    if (isListening) {
      speechRecognitionRef.current?.stop();
      setIsListening(false);
      return;
    }

    const SpeechRecognition = (window as VoiceWindow).SpeechRecognition || (window as VoiceWindow).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      alert('المتصفح لا يدعم الإدخال الصوتي. جرب متصفح Google Chrome أو Microsoft Edge.');
      return;
    }

    try {
      const signal = sessionRequest.current?.signal;
      const recognition = new SpeechRecognition();
      recognition.lang = 'ar-EG';
      recognition.continuous = false;
      recognition.interimResults = false;

      recognition.onstart = () => {
        if (signal?.aborted) return;
        setIsListening(true);
      };

      recognition.onresult = event => {
        if (signal?.aborted) return;
        const transcript = event.results[0]?.[0]?.transcript;
        if (transcript) {
          setInputMessage(prev => (prev ? `${prev} ${transcript}` : transcript));
        }
      };

      recognition.onerror = () => {
        if (signal?.aborted) return;
        setIsListening(false);
      };

      recognition.onend = () => {
        if (signal?.aborted) return;
        setIsListening(false);
      };

      speechRecognitionRef.current = recognition;
      recognition.start();
    } catch {
      setIsListening(false);
    }
  };

  // Text-to-Speech (Speak response aloud)
  const speakMessage = (id: string, text: string) => {
    if (!('speechSynthesis' in window)) return;

    if (speakingMsgId === id) {
      window.speechSynthesis.cancel();
      setSpeakingMsgId(null);
      return;
    }

    window.speechSynthesis.cancel();
    // Clean markdown stars/bullets for voice
    const cleanSpeech = text
      .replace(/[*#_`]/g, '')
      .replace(/•/g, '')
      .replace(/https?:\/\/\S+/g, '');

    const utterance = new SpeechSynthesisUtterance(cleanSpeech);
    utterance.lang = 'ar-EG';
    utterance.rate = 1.0;
    utterance.pitch = 1.0;

    utterance.onend = () => setSpeakingMsgId(null);
    utterance.onerror = () => setSpeakingMsgId(null);

    setSpeakingMsgId(id);
    window.speechSynthesis.speak(utterance);
  };

  // Copy text to clipboard
  const copyMessage = (id: string, text: string) => {
    const signal = sessionRequest.current?.signal;
    navigator.clipboard.writeText(text).then(() => {
      if (signal?.aborted) return;
      setCopiedId(id);
      setTimeout(() => { if (!signal?.aborted) setCopiedId(null); }, 2000);
    }).catch(() => {});
  };

  const handleSendMessage = async (textToSend?: string) => {
    const text = (textToSend || inputMessage).trim();
    if (!text || loading) return;
    const signal = sessionRequest.current?.signal;
    if (!signal || signal.aborted) return;

    // Stop speaking if active
    if (speakingMsgId) {
      window.speechSynthesis?.cancel();
      setSpeakingMsgId(null);
    }

    playChime('send');

    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      sender: 'user',
      text,
      timestamp: new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' }),
    };

    setMessages(prev => [...prev, userMsg]);
    if (!textToSend) setInputMessage('');
    setLoading(true);

    try {
      const history = messages.slice(-6).map(m => ({
        role: m.sender === 'user' ? ('user' as const) : ('model' as const),
        parts: m.text,
      }));

      const data = await serverApi<{ reply: string; data?: { type?: string }; suggestedActions?: string[] }>('/api/assistant', {
        method: 'POST',
        signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'chat', message: text, history }),
      });

      if (signal.aborted) return;

      playChime('receive');

      const botMsg: ChatMessage = {
        id: `bot-${Date.now()}`,
        sender: 'assistant',
        text: data.reply,
        timestamp: new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' }),
        data: data.data,
        suggestedActions: data.suggestedActions,
      };

      setMessages(prev => [...prev, botMsg]);

      if (data.data?.type === 'action_create_complaint' && canCreateTickets) {
        setActiveTab('create_ticket');
      }
    } catch (err) {
      if (signal.aborted) return;
      const errorMsg: ChatMessage = {
        id: `error-${Date.now()}`,
        sender: 'assistant',
        text: `⚠️ عذراً يا فندم: ${err instanceof Error ? err.message : 'حدث خطأ أثناء معالجة الطلب.'}`,
        timestamp: new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' }),
      };
      setMessages(prev => [...prev, errorMsg]);
    } finally {
      if (!signal.aborted) setLoading(false);
    }
  };

  // Ticket Lookup Handler
  const handleQueryTicket = async (e?: FormEvent) => {
    if (e) e.preventDefault();
    if (!canQueryTickets || !ticketSearchInput.trim() || ticketLoading) return;
    const signal = sessionRequest.current?.signal;
    if (!signal || signal.aborted) return;

    setTicketLoading(true);
    setTicketError('');
    setTicketResult(null);

    try {
      const data = await serverApi<{ found: false; message?: string } | { found: true; ticket: TicketInfo }>('/api/assistant', {
        method: 'POST',
        signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'query_ticket', ticketNumber: ticketSearchInput.trim() }),
      });

      if (signal.aborted) return;

      if (!data.found) {
        setTicketError(data.message || 'لم يتم العثور على تذكرة بهذا الرقم.');
      } else {
        setTicketResult(data.ticket);
      }
    } catch (err) {
      if (!signal.aborted) setTicketError(err instanceof Error ? err.message : 'حدث خطأ أثناء الاستعلام.');
    } finally {
      if (!signal.aborted) setTicketLoading(false);
    }
  };

  // Ticket Create Handler
  const handleCreateTicket = async (e: FormEvent) => {
    e.preventDefault();
    if (!canCreateTickets || !newSubject.trim() || !newDescription.trim() || createLoading) return;
    const signal = sessionRequest.current?.signal;
    if (!signal || signal.aborted) return;

    setCreateLoading(true);
    setCreateError('');
    setCreateSuccess('');

    try {
      const data = await serverApi<{ ticket: Pick<TicketInfo, 'reference' | 'subject' | 'statusArabic'> }>('/api/assistant', {
        method: 'POST',
        signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create_ticket',
          subject: newSubject.trim(),
          category: newCategory,
          priority: newPriority,
          branchId: newBranchId || undefined,
          description: newDescription.trim(),
          contactName: newContactName.trim() || undefined,
          contactPhone: newContactPhone.trim() || undefined,
        }),
      });

      if (signal.aborted) return;

      const ticketRef = data.ticket.reference;
      setCreateSuccess(`تم تسجيل الشكوى بنجاح برقم: ${ticketRef}`);

      const successMsg: ChatMessage = {
        id: `ticket-created-${Date.now()}`,
        sender: 'assistant',
        text: `✅ **تم تسجيل شكواك بنجاح!**\n\n• **رقم التذكرة:** **${ticketRef}**\n• **الموضوع:** ${data.ticket.subject}\n• **الحالة:** ${data.ticket.statusArabic}\n\nيمكنك الاستعلام عن الشكوى في أي وقت من خلال هذا الرقم.`,
        timestamp: new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' }),
        suggestedActions: [`استعلام عن الشكوى ${ticketRef}`, ...(actor?.canSales ? ['إيه أخبار المبيعات النهاردة؟'] : ['الرئيسية'])],
      };

      setMessages(prev => [...prev, successMsg]);

      setNewSubject('');
      setNewDescription('');
      setNewContactName('');
      setNewContactPhone('');

      setTimeout(() => {
        if (signal.aborted) return;
        setActiveTab('chat');
        setCreateSuccess('');
      }, 1800);
    } catch (err) {
      if (!signal.aborted) setCreateError(err instanceof Error ? err.message : 'حدث خطأ أثناء تسجيل الشكوى.');
    } finally {
      if (!signal.aborted) setCreateLoading(false);
    }
  };

  const triggerQuickReport = (type: string) => {
    if (type === 'sales') handleSendMessage('إيه أخبار مبيعات النهاردة والشهر؟');
    if (type === 'inventory') handleSendMessage('في أي بضاعة أو أصناف ناقصة في المخزن؟');
    if (type === 'shifts') handleSendMessage('مين شغال كاشير دلوقتي وحالة الورديات إيه؟');
    setActiveTab('chat');
  };

  return (
    <>
      {/* Floating Action Button (FAB) - On the Right */}
      {!isOpen && (
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          className="ai-chatbot-fab"
          aria-label="المساعد الذكي"
          title={`المساعد الذكي لنظام ${systemName}`}
        >
          <div className="ai-chatbot-fab-glow" />
          <div className="ai-chatbot-fab-icon">
            <Sparkles size={24} className="sparkle-spin" />
          </div>
          <span className="ai-chatbot-fab-label">المساعد الذكي</span>
          <span className="ai-chatbot-online-pulse" />
        </button>
      )}

      {/* Chat Window Modal - On the Right */}
      {isOpen && (
        <div ref={dialogRef} tabIndex={-1} className="ai-chatbot-window" role="dialog" aria-modal="true" aria-labelledby="ai-chatbot-title" dir="rtl">
          {/* Header */}
          <div className="ai-chatbot-header">
            <div className="ai-chatbot-header-info">
              <div className="ai-chatbot-avatar">
                <Sparkles size={20} />
                <span className="ai-avatar-badge" />
              </div>
              <div>
                <h3 className="ai-chatbot-title" id="ai-chatbot-title">
                  {`مساعد ${systemName} الذكي`}
                  <span className={`ai-mode-pill ${hasGeminiKey ? 'gemini' : 'built-in'}`}>
                    {hasGeminiKey ? 'Gemini AI' : 'Smart Interactive'}
                  </span>
                </h3>
                <p className="ai-chatbot-subtitle">
                  {!actor ? 'محادثة حية • متابعة الشكاوى • دعم فني' : 'محادثة حية • تقارير فورية • متابعة الشكاوى'}
                </p>
              </div>
            </div>

            <div className="ai-chatbot-header-actions">
              <button
                type="button"
                onClick={() => {
                  window.speechSynthesis?.cancel();
                  setSpeakingMsgId(null);
                  setMessages(messages.slice(0, 1));
                }}
                className="ai-header-btn"
                aria-label="بدء محادثة جديدة"
                title="بدء محادثة جديدة"
              >
                <RefreshCw size={15} />
              </button>
              <button
                type="button"
                onClick={() => {
                  window.speechSynthesis?.cancel();
                  setSpeakingMsgId(null);
                  setIsOpen(false);
                }}
                className="ai-header-btn"
                aria-label="تصغير"
                title="تصغير"
              >
                <Minimize2 size={16} />
              </button>
              <button
                type="button"
                onClick={() => {
                  window.speechSynthesis?.cancel();
                  setSpeakingMsgId(null);
                  setIsOpen(false);
                }}
                className="ai-header-btn close"
                aria-label="إغلاق"
                title="إغلاق"
              >
                <X size={18} />
              </button>
            </div>
          </div>

          {/* Navigation Tabs */}
          <div className="ai-chatbot-tabs" role="group" aria-label="أقسام المساعد الذكي">
            <button
              type="button"
              aria-pressed={activeTab === 'chat'}
              className={`ai-tab-btn ${activeTab === 'chat' ? 'active' : ''}`}
              onClick={() => setActiveTab('chat')}
            >
              <MessageSquare size={14} />
              <span>المحادثة الحية</span>
            </button>
            {canQueryTickets && <button
              type="button"
              aria-pressed={activeTab === 'query_ticket'}
              className={`ai-tab-btn ${activeTab === 'query_ticket' ? 'active' : ''}`}
              onClick={() => setActiveTab('query_ticket')}
            >
              <Search size={14} />
              <span>استعلام شكوى</span>
            </button>}
            {canCreateTickets && <button
              type="button"
              aria-pressed={activeTab === 'create_ticket'}
              className={`ai-tab-btn ${activeTab === 'create_ticket' ? 'active' : ''}`}
              onClick={() => setActiveTab('create_ticket')}
            >
              <PlusCircle size={14} />
              <span>تقديم شكوى</span>
            </button>}
            <button
              type="button"
              aria-pressed={activeTab === 'quick_reports'}
              className={`ai-tab-btn ${activeTab === 'quick_reports' ? 'active' : ''}`}
              onClick={() => setActiveTab('quick_reports')}
            >
              <BarChart3 size={14} />
              <span>{!actor ? '🔒 تقارير سريعة' : 'تقارير سريعة'}</span>
            </button>
          </div>

          {/* TAB 1: Chat Conversation */}
          {activeTab === 'chat' && (
            <>
              <div className="ai-chat-messages">
                {messages.map(msg => (
                  <div
                    key={msg.id}
                    className={`ai-message-row ${msg.sender === 'user' ? 'user-row' : 'bot-row'}`}
                  >
                    {msg.sender === 'assistant' && (
                      <div className="ai-msg-avatar">
                        <Sparkles size={14} />
                      </div>
                    )}
                    <div className="ai-message-bubble">
                      <div className="ai-message-text" style={{ whiteSpace: 'pre-wrap' }}>
                        {msg.text}
                      </div>

                      {/* Message Actions (TTS Voice, Copy) */}
                      <div className="ai-msg-footer">
                        <span className="ai-message-time">{msg.timestamp}</span>
                        {msg.sender === 'assistant' && (
                          <div className="ai-msg-tools">
                            <button
                              type="button"
                              onClick={() => speakMessage(msg.id, msg.text)}
                              className={`ai-tool-btn ${speakingMsgId === msg.id ? 'active' : ''}`}
                              aria-label={speakingMsgId === msg.id ? 'إيقاف الصوت' : 'استمع للرد بصوت'}
                              title={speakingMsgId === msg.id ? 'إيقاف الصوت' : 'استمع للرد بصوت'}
                            >
                              {speakingMsgId === msg.id ? <VolumeX size={13} /> : <Volume2 size={13} />}
                            </button>
                            <button
                              type="button"
                              onClick={() => copyMessage(msg.id, msg.text)}
                              className="ai-tool-btn"
                              aria-label="نسخ الرد"
                              title="نسخ الرد"
                            >
                              {copiedId === msg.id ? <Check size={13} color="var(--ok)" /> : <Copy size={13} />}
                            </button>
                          </div>
                        )}
                      </div>

                      {/* Interactive Suggested Chips */}
                      {msg.suggestedActions && msg.suggestedActions.length > 0 && (
                        <div className="ai-suggested-actions">
                          {msg.suggestedActions.map((action, idx) => (
                            <button
                              key={idx}
                              className="ai-action-chip"
                              onClick={() => {
                                if (canCreateTickets && (action.includes('فتح نموذج') || action.includes('تقديم شكوى جديدة'))) {
                                  setActiveTab('create_ticket');
                                } else {
                                  handleSendMessage(action);
                                }
                              }}
                            >
                              {action}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                ))}

                {loading && (
                  <div className="ai-message-row bot-row">
                    <div className="ai-msg-avatar">
                      <Sparkles size={14} className="sparkle-spin" />
                    </div>
                    <div className="ai-message-bubble loading-bubble">
                      <span className="ai-typing-dot" />
                      <span className="ai-typing-dot" />
                      <span className="ai-typing-dot" />
                      <span style={{ marginRight: 8, fontSize: 12, color: 'var(--muted)', fontWeight: 600 }}>
                        جارٍ التفكير وجلب البيانات...
                      </span>
                    </div>
                  </div>
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Chat Input Bar with Speech Mic and Send */}
              <form
                className="ai-chat-input-bar"
                onSubmit={e => {
                  e.preventDefault();
                  handleSendMessage();
                }}
              >
                <button
                  type="button"
                  className={`ai-mic-btn ${isListening ? 'listening' : ''}`}
                  onClick={toggleVoiceInput}
                  aria-label={isListening ? 'إيقاف الاستماع الصوتي' : 'تحدث بصوتك'}
                  title={isListening ? 'جارٍ الاستماع... اضغط للإيقاف' : 'اضغط للتحدث بصوتك 🎙️'}
                >
                  {isListening ? <MicOff size={16} /> : <Mic size={16} />}
                </button>

                <input
                  type="text"
                  aria-label="رسالتك للمساعد الذكي"
                  placeholder={isListening ? 'اتكلم، سامعك وبكتب كلامك...' : 'اتكلم معاي عادي أو اسأل عن أي تقرير أو شكوى...'}
                  value={inputMessage}
                  onChange={e => setInputMessage(e.target.value)}
                  disabled={loading}
                />

                <button
                  type="submit"
                  className="ai-send-btn"
                  disabled={!inputMessage.trim() || loading}
                  aria-label="إرسال"
                  title="إرسال"
                >
                  <Send size={16} />
                </button>
              </form>
            </>
          )}

          {/* TAB 2: Query Support Ticket Status */}
          {activeTab === 'query_ticket' && canQueryTickets && (
            <div className="ai-panel-content">
              <div className="ai-panel-header">
                <h4>الاستعلام عن حالة شكوى / تذكرة</h4>
                <p>أدخل رقم الشكوى للاطلاع على حالتها، الردود، والمسؤول عنها فوراً.</p>
              </div>

              <form onSubmit={handleQueryTicket} className="ai-ticket-search-form">
                <div className="ai-search-input-wrap">
                  <Search size={18} className="search-icon" />
                  <input
                    type="text"
                    aria-label="رقم الشكوى أو التذكرة"
                    placeholder="مثال: SR-000001 أو رقم 1"
                    value={ticketSearchInput}
                    onChange={e => setTicketSearchInput(e.target.value)}
                    required
                  />
                  <button type="submit" className="primary" disabled={ticketLoading}>
                    {ticketLoading ? 'جارٍ البحث…' : 'استعلام'}
                  </button>
                </div>
              </form>

              {ticketError && (
                <div className="ai-alert error">
                  <AlertCircle size={16} />
                  <span>{ticketError}</span>
                </div>
              )}

              {ticketResult && (
                <div className="ai-ticket-card">
                  <div className="ai-ticket-card-header">
                    <div>
                      <span className="ai-ticket-ref">{ticketResult.reference}</span>
                      <h4 className="ai-ticket-subj">{ticketResult.subject}</h4>
                    </div>
                    <span className={`ai-ticket-status-badge status-${ticketResult.status.toLowerCase()}`}>
                      {ticketResult.statusArabic}
                    </span>
                  </div>

                  <div className="ai-ticket-facts">
                    <div>
                      <span>الفرع:</span>
                      <strong>{ticketResult.branchName}</strong>
                    </div>
                    <div>
                      <span>التصنيف:</span>
                      <strong>{ticketResult.categoryArabic}</strong>
                    </div>
                    <div>
                      <span>الأولوية:</span>
                      <strong>{ticketResult.priorityArabic}</strong>
                    </div>
                    <div>
                      <span>المسؤول:</span>
                      <strong>{ticketResult.assigneeName}</strong>
                    </div>
                    <div>
                      <span>تاريخ التسجيل:</span>
                      <strong>{new Date(ticketResult.createdAt).toLocaleDateString('ar-EG')}</strong>
                    </div>
                  </div>

                  <div className="ai-ticket-desc">
                    <label>تفاصيل الشكوى:</label>
                    <p>{ticketResult.description}</p>
                  </div>

                  {ticketResult.messages && ticketResult.messages.length > 0 && (
                    <div className="ai-ticket-replies">
                      <label>الردود والملاحظات:</label>
                      <div className="replies-list">
                        {ticketResult.messages.map((m, idx) => (
                          <div key={idx} className="reply-item">
                            <div className="reply-meta">
                              <strong>{m.author}</strong>
                              <small>{new Date(m.createdAt).toLocaleDateString('ar-EG')}</small>
                            </div>
                            <p>{m.message}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <button
                    className="ai-card-btn"
                    onClick={() => {
                      handleSendMessage(`ما هو موقف وتفاصيل الشكوى ${ticketResult.reference}؟`);
                      setActiveTab('chat');
                    }}
                  >
                    متابعة في المحادثة الذكية <ArrowRight size={14} />
                  </button>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: Create Support Ticket / Complaint */}
          {activeTab === 'create_ticket' && canCreateTickets && (
            <div className="ai-panel-content">
              <div className="ai-panel-header">
                <h4>تقديم شكوى أو طلب دعم فني</h4>
                <p>سيتم تسجيل الشكوى فوراً في النظام وتوجيهها للمسؤول المختص للمتابعة.</p>
              </div>

              {createSuccess && (
                <div className="ai-alert success">
                  <CheckCircle2 size={16} />
                  <span>{createSuccess}</span>
                </div>
              )}

              {createError && (
                <div className="ai-alert error">
                  <AlertCircle size={16} />
                  <span>{createError}</span>
                </div>
              )}

              <form onSubmit={handleCreateTicket} className="ai-create-ticket-form">
                <div className="form-group">
                  <label>عنوان الشكوى / المشكلة *</label>
                  <input
                    type="text"
                    required
                    placeholder="مثال: مشكلة في طباعة فاتورة أو عطل في قارئ الباركود"
                    value={newSubject}
                    onChange={e => setNewSubject(e.target.value)}
                    maxLength={150}
                  />
                </div>

                <div className="form-row">
                  <div className="form-group">
                    <label>التصنيف</label>
                    <select value={newCategory} onChange={e => setNewCategory(e.target.value)}>
                      <option value="GENERAL">عام</option>
                      <option value="TECHNICAL">مشكلة فنية / تقنية</option>
                      <option value="SALES">مبيعات وفواتير</option>
                      <option value="INVENTORY">مخزون وأصناف</option>
                      <option value="CUSTOMER">خدمة عملاء</option>
                      <option value="ACCESS">صلاحيات ودخول</option>
                      <option value="OTHER">أخرى</option>
                    </select>
                  </div>

                  <div className="form-group">
                    <label>الأولوية</label>
                    <select value={newPriority} onChange={e => setNewPriority(e.target.value)}>
                      <option value="NORMAL">عادية (خلال 72 ساعة)</option>
                      <option value="IMPORTANT">هامة (خلال 24 ساعة)</option>
                      <option value="URGENT">عاجلة (خلال 4 ساعات)</option>
                      <option value="CRITICAL">حرجة / عطل كامل (خلال ساعة)</option>
                    </select>
                  </div>
                </div>

                {branches.length > 0 && (
                  <div className="form-group">
                    <label>الفرع المعني</label>
                    <select value={newBranchId} onChange={e => setNewBranchId(e.target.value)}>
                      <option value="">الفرع الافتراضي</option>
                      {branches.map(b => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="form-row">
                  <div className="form-group">
                    <label>اسم مقدم الشكوى (اختياري)</label>
                    <input
                      type="text"
                      placeholder="الاسم"
                      value={newContactName}
                      onChange={e => setNewContactName(e.target.value)}
                    />
                  </div>
                  <div className="form-group">
                    <label>رقم الهاتف للتواصل (اختياري)</label>
                    <input
                      type="tel"
                      placeholder="01xxxxxxxxx"
                      value={newContactPhone}
                      onChange={e => setNewContactPhone(e.target.value)}
                    />
                  </div>
                </div>

                <div className="form-group">
                  <label>تفاصيل الشكوى والملاحظات *</label>
                  <textarea
                    required
                    rows={4}
                    placeholder="اشرح المشكلة بالتفصيل، وقت حدوثها، والأجهزة أو الفواتير المرتبطة بها..."
                    value={newDescription}
                    onChange={e => setNewDescription(e.target.value)}
                    minLength={10}
                    maxLength={4000}
                  />
                </div>

                <button type="submit" className="primary submit-ticket-btn" disabled={createLoading}>
                  {createLoading ? 'جارٍ حفظ وتسجيل الشكوى…' : 'تسجيل الشكوى الآن'}
                </button>
              </form>
            </div>
          )}

          {/* TAB 4: Instant Quick Reports */}
          {activeTab === 'quick_reports' && (
            <div className="ai-panel-content">
              {!actor ? (
                <div className="ai-reports-locked">
                  <div className="ai-reports-locked-icon">
                    <AlertCircle size={32} />
                  </div>
                  <h4>
                    🔒 تقارير المبيعات والمخزون محمية
                  </h4>
                  <p>
                    أنت غير مسجل الدخول حالياً. هذه التقارير والبيانات المالية الحية مشفرة وسرية، وتتطلب تسجيل الدخول بحساب موظف مصرح له لعرضها.
                  </p>
                  <a href="/login" className="primary ai-login-link">
                    تسجيل الدخول للنظام
                  </a>
                </div>
              ) : (
                <>
                  <div className="ai-panel-header">
                    <h4>التقارير والإحصائيات السريعة ({actor.displayName})</h4>
                    <p>اضغط على أي تقرير مصرح لك به لعرض إحصائياته المباشرة فوراً:</p>
                  </div>

                  <div className="ai-quick-reports-grid">
                    <button
                      className={`ai-report-card ${!actor.canSales ? 'locked' : ''}`}
                      onClick={() => {
                        if (!actor.canSales) {
                          alert('حسابك الحالي لا يمتلك صلاحية استعراض تقارير المبيعات.');
                          return;
                        }
                        triggerQuickReport('sales');
                      }}
                      style={!actor.canSales ? { opacity: 0.5, cursor: 'not-allowed' } : {}}
                    >
                      <div className="report-card-icon sales">
                        <BarChart3 size={24} />
                      </div>
                      <div className="report-card-text">
                        <strong>
                          تقرير المبيعات والإيرادات
                          {!actor.canSales && <span className="ai-report-locked-label" style={{ fontSize: '0.75rem', marginRight: '6px' }}>🔒 غير مصرح</span>}
                        </strong>
                        <span>إجمالي المبيعات، عدد الفواتير، والمنتجات الأكثر مبيعاً</span>
                      </div>
                    </button>

                    <button
                      className={`ai-report-card ${!actor.canInventory ? 'locked' : ''}`}
                      onClick={() => {
                        if (!actor.canInventory) {
                          alert('حسابك الحالي لا يمتلك صلاحية استعراض المخزون.');
                          return;
                        }
                        triggerQuickReport('inventory');
                      }}
                      style={!actor.canInventory ? { opacity: 0.5, cursor: 'not-allowed' } : {}}
                    >
                      <div className="report-card-icon inventory">
                        <Package size={24} />
                      </div>
                      <div className="report-card-text">
                        <strong>
                          نواقص المخزون والأصناف
                          {!actor.canInventory && <span className="ai-report-locked-label" style={{ fontSize: '0.75rem', marginRight: '6px' }}>🔒 غير مصرح</span>}
                        </strong>
                        <span>المنتجات التي قاربت على النفاد تحت حد الأمان المطلوب</span>
                      </div>
                    </button>

                    <button
                      className={`ai-report-card ${!actor.canShifts ? 'locked' : ''}`}
                      onClick={() => {
                        if (!actor.canShifts) {
                          alert('حسابك الحالي لا يمتلك صلاحية استعراض الورديات والخزائن.');
                          return;
                        }
                        triggerQuickReport('shifts');
                      }}
                      style={!actor.canShifts ? { opacity: 0.5, cursor: 'not-allowed' } : {}}
                    >
                      <div className="report-card-icon shifts">
                        <Layers size={24} />
                      </div>
                      <div className="report-card-text">
                        <strong>
                          الورديات والخزائن المفتوحة
                          {!actor.canShifts && <span className="ai-report-locked-label" style={{ fontSize: '0.75rem', marginRight: '6px' }}>🔒 غير مصرح</span>}
                        </strong>
                        <span>متابعة الكاشير، العهد النقدية، وفروع العمل النشطة الآن</span>
                      </div>
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      )}
    </>
  );
}
