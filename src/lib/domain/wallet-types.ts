export const walletProviders = ['VODAFONE_CASH', 'INSTAPAY', 'ETISALAT_CASH', 'ORANGE_CASH', 'WE_PAY', 'BANK_WALLET'] as const;
export type WalletProvider = typeof walletProviders[number];
export type WalletTransferStatus = 'PENDING' | 'CONFIRMED' | 'REJECTED' | 'EXPIRED';

export interface ParsedSms {
  provider: WalletProvider;
  amount: number | null;
  senderPhone: string | null;
  reference: string | null;
}

export interface CreateTransferInput {
  provider: WalletProvider;
  merchantPhone?: string;
  senderPhone: string;
  amount: number;
  referenceNumber?: string;
  saleId?: string;
  onlineOrderId?: string;
  notes?: string;
  confirmed: boolean;
}

export type WalletCheckoutDraft = Omit<CreateTransferInput, 'saleId' | 'onlineOrderId'>;

export interface WalletTransferRow {
  id: string;
  provider: WalletProvider;
  merchant_phone: string;
  sender_phone: string;
  amount: string | number;
  reference_number: string | null;
  status: WalletTransferStatus;
  sale_id: string | null;
  online_order_id: string | null;
  notes: string | null;
  verified_at: Date | string | null;
  verified_by: string | null;
  created_at: Date | string;
  branch_id: string | null;
  online_order_number: string | null;
  pos_sale_number: string | null;
  verified_by_name: string | null;
}

export interface IncomingWalletSms {
  phone: string;
  sender: string;
  body: string;
}
