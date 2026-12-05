import type { Division, EventDay } from "../constants";
import type { DuplicateKuitansi } from "./errors";

export type ParsedMember = {
  name: string;
  role: "panitia" | "peserta";
  division: string | null;
  htmStatus: "UNPAID" | "PARTIAL" | "PENDING_VERIFICATION" | "PAID";
  htmPaidAmount: number;
  htmPaidAt: string | null;
  htmPaymentMethod: string | null;
  htmReceiptNote: string | null;
  rabes1Paid: boolean;
  rabes2Paid: boolean;
  ratekPaid: boolean;
};

export type ParsedBudgetItem = {
  phaseCode: number;
  division: Division;
  itemName: string;
  qty: number;
  unit: string;
  unitPrice: number;
  totalBudget: number;
  sourceRow: number;
};

export type ParsedTransactionItem = {
  description: string;
  qty: number;
  unit: string;
  unitPrice: number;
  subtotal: number;
  sourceRow: number;
};

export type ParsedTransaction = {
  transactionDate: string;
  eventDay: EventDay;
  type: "DEBET" | "KREDIT";
  division: Division;
  receiptCode: string | null;
  totalAmount: number;
  items: ParsedTransactionItem[];
  sourceRows: number[];
};

export type ParsedImport = {
  initialBalance: number;
  members: ParsedMember[];
  budgetItems: ParsedBudgetItem[];
  budgetDivisions: Division[];
  transactions: ParsedTransaction[];
  duplicates: DuplicateKuitansi[];
  headerRows: {
    iuran: number;
    htm: number;
    budget: number;
    transparansi: number;
  };
};

export type ImportSummary = {
  importBatchId: string;
  members: {
    panitia: number;
    peserta: number;
  };
  budgetItems: {
    count: number;
    totalBudget: number;
    divisions: Division[];
  };
  wallets: {
    muniInitialBalance: number;
    muniDanaInitialBalance: number;
    ririInitialBalance: number;
    totalInitialBalance: number;
  };
  transactions: {
    debetCount: number;
    debetTotal: number;
    kreditHeaderCount: number;
    kreditItemCount: number;
    kreditTotal: number;
  };
  kasRiil: number;
  duplicateReceiptCodes: number;
};

export type ImportPreview = Omit<ImportSummary, "importBatchId" | "wallets" | "kasRiil"> & {
  initialBalance: number;
};
