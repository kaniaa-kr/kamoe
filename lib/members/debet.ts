import type { DbExecutor } from "../db/executor";
import {
  auditLogs,
  transactionItems,
  transactions,
  type Member,
  type Transaction,
} from "../db/schema";
import { MANUAL_SOURCE, mapEventDay } from "../constants";

export type MemberPaymentType = "HTM" | "RABES_1" | "RABES_2" | "RATEK";

export type InsertMemberDebetInput = {
  member: Member;
  paymentType: MemberPaymentType;
  amount: number;
  description: string;
  walletId: string;
  transactionDate: string;
  receiptImageUrls?: string[];
  notes?: string | null;
  auditPayload?: Record<string, unknown>;
};

/**
 * Membuat header transaksi DEBET + satu baris item + audit log dalam executor
 * yang sama. Pemanggil bertanggung jawab membungkusnya dalam transaksi DB.
 */
export async function insertMemberDebet(
  executor: DbExecutor,
  input: InsertMemberDebetInput,
): Promise<Transaction> {
  const [transaction] = await executor
    .insert(transactions)
    .values({
      transactionDate: input.transactionDate,
      eventDay: mapEventDay(input.transactionDate),
      type: "DEBET",
      division: "Bendahara",
      memberId: input.member.id,
      paymentType: input.paymentType,
      receiptCode: null,
      receiptImageUrls: input.receiptImageUrls ?? [],
      walletId: input.walletId,
      totalAmount: input.amount,
      notes: input.notes ?? null,
      source: MANUAL_SOURCE,
      isDeleted: false,
      updatedAt: new Date(),
    })
    .returning();

  await executor.insert(transactionItems).values({
    transactionId: transaction.id,
    budgetItemId: null,
    description: input.description,
    qty: 1,
    unit: "Orang",
    unitPrice: input.amount,
    subtotal: input.amount,
  });

  await executor.insert(auditLogs).values({
    actor: "BENDAHARA",
    source: MANUAL_SOURCE,
    entityType: "TRANSACTION",
    entityId: transaction.id,
    action: "CREATE",
    payload: {
      memberId: input.member.id,
      memberName: input.member.name,
      paymentType: input.paymentType,
      amount: input.amount,
      walletId: input.walletId,
      transactionDate: input.transactionDate,
      receiptImageUrls: input.receiptImageUrls ?? [],
      ...input.auditPayload,
    },
  });

  return transaction;
}

export function htmDescription(member: Member): string {
  return `HTM ${member.role === "panitia" ? "Panitia" : "Peserta"} - ${member.name}`;
}

export function iuranDescription(member: Member, paymentType: MemberPaymentType): string {
  return `Iuran ${paymentType} - ${member.name}`;
}
