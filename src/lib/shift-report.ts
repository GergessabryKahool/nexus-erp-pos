export type ActiveShift = {
  id: string; userId: string; cashierName: string; branchId: string;
  branchName: string; registerName: string; openedAt: string;
};

export type ShiftClosureReport = {
  version: 1; id: string; company: string; branchName: string; registerName: string;
  cashierName: string; closedByName: string; openedAt: string; closedAt: string;
  openingCash: number; expectedCash: number; actualCash: number; variance: number;
  notes: string;
  sales: { count: number; subtotal: number; discount: number; tax: number; tips: number; total: number };
  payments: Array<{ method: string; count: number; amount: number }>;
  movements: Array<{ type: string; source: string; count: number; amount: number }>;
};
