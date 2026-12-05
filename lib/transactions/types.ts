import type { WalletHolder } from "../constants";

export type TransactionTypeInput = "DEBET" | "KREDIT";

export type TransactionItemInput = {
  description: string;
  qty: number;
  unit: string;
  unitPrice: number;
  budgetItemId?: string | null;
};

export type CreateTransactionInput = {
  type: TransactionTypeInput;
  transactionDate: string;
  division?: string;
  walletId?: string;
  walletHolder?: WalletHolder;
  memberId?: string | null;
  paymentType?: "HTM" | "RABES_1" | "RABES_2" | "RATEK" | "LAINNYA" | null;
  notes?: string | null;
  receiptImageUrls?: string[];
  manualReceiptCode?: boolean;
  receiptCode?: string | null;
  items: TransactionItemInput[];
};

export type UpdateTransactionInput = CreateTransactionInput & {
  updatedAt: string;
};
