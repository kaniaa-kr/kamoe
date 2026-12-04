import { and, eq } from "drizzle-orm";
import type { DbExecutor } from "../db/executor";
import { getAppSettings } from "../db/settings";
import { members, transactions, type Member } from "../db/schema";

export type MemberHtmStatus = "UNPAID" | "PARTIAL" | "PENDING_VERIFICATION" | "PAID";

function resolveHtmStatus(
  currentStatus: string,
  paidAmount: number,
  htmAmount: number,
): MemberHtmStatus {
  if (paidAmount >= htmAmount) return "PAID";
  if (paidAmount > 0) return "PARTIAL";
  // Guard AT-11: jangan menimpa PENDING_VERIFICATION menjadi UNPAID selama
  // belum ada pembayaran HTM yang tercatat.
  if (currentStatus === "PENDING_VERIFICATION") return "PENDING_VERIFICATION";
  return "UNPAID";
}

/**
 * Menghitung ulang seluruh cache HTM & iuran anggota dari tabel transactions
 * (single source of truth). Hanya transaksi aktif (`is_deleted = FALSE`) yang
 * diperhitungkan.
 */
export async function syncMemberCache(
  executor: DbExecutor,
  memberId: string,
  htmAmount?: number,
): Promise<Member | null> {
  const [member] = await executor.select().from(members).where(eq(members.id, memberId)).limit(1);
  if (!member) return null;

  const amount = htmAmount ?? (await getAppSettings(executor)).htmAmount;

  const activeDebetRows = await executor
    .select({
      paymentType: transactions.paymentType,
      totalAmount: transactions.totalAmount,
      transactionDate: transactions.transactionDate,
    })
    .from(transactions)
    .where(
      and(
        eq(transactions.memberId, memberId),
        eq(transactions.type, "DEBET"),
        eq(transactions.isDeleted, false),
      ),
    );

  const htmRows = activeDebetRows.filter((row) => row.paymentType === "HTM");
  const htmPaidAmount = htmRows.reduce((sum, row) => sum + row.totalAmount, 0);
  const htmPaidAt =
    htmRows.length === 0
      ? null
      : htmRows.reduce(
          (latest, row) => (row.transactionDate > latest ? row.transactionDate : latest),
          htmRows[0].transactionDate,
        );

  const htmStatus = resolveHtmStatus(member.htmStatus, htmPaidAmount, amount);

  const [updated] = await executor
    .update(members)
    .set({
      htmPaidAmount,
      htmPaidAt,
      htmStatus,
      rabes1Paid: activeDebetRows.some((row) => row.paymentType === "RABES_1"),
      rabes2Paid: activeDebetRows.some((row) => row.paymentType === "RABES_2"),
      ratekPaid: activeDebetRows.some((row) => row.paymentType === "RATEK"),
      updatedAt: new Date(),
    })
    .where(eq(members.id, memberId))
    .returning();

  return updated;
}
