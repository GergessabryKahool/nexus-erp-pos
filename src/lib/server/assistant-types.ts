import type { SupportCategory, SupportPriority } from '@/lib/domain/support';

export interface AssistantChatRequest {
  message: string;
  history?: Array<{ role: 'user' | 'model'; parts: string }>;
}

export interface ComplaintSubmission {
  subject: string;
  category: SupportCategory;
  priority: SupportPriority;
  description: string;
  branchId?: string;
  contactName?: string;
  contactPhone?: string;
}

export interface SystemStats {
  salesToday: { count: number; total: number };
  salesMonth: { count: number; total: number };
  openShiftsCount: number;
  lowStockCount: number;
  openTicketsCount: number;
  totalProductsCount: number;
  branches: Array<{ id: string; name: string; code: string }>;
}


export interface AssistantResponse { reply: string; data?: Record<string, unknown>; suggestedActions?: string[] }
