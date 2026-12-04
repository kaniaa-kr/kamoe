import { and, eq, isNotNull } from "drizzle-orm";
import type { DbExecutor } from "../db/executor";
import { transactions } from "../db/schema";

export function receiptPrefix(division: string, phaseCode: string): string {
  return `Nota ${division} ${phaseCode}.`;
}

/**
 * Nomor urut diambil dari MAX nomor pada bidang + fase yang sama, termasuk
 * transaksi yang sudah di-soft-delete. Nomor tidak pernah dipakai ulang.
 */
export async function nextReceiptSequence(
  executor: DbExecutor,
  division: string,
  phaseCode: string,
): Promise<number> {
  const rows = await executor
    .select({ receiptCode: transactions.receiptCode })
    .from(transactions)
    .where(and(eq(transactions.division, division), isNotNull(transactions.receiptCode)));

  const prefix = receiptPrefix(division, phaseCode);
  let maximum = 0;

  for (const row of rows) {
    const code = row.receiptCode;
    if (!code || !code.startsWith(prefix)) continue;
    const suffix = code.slice(prefix.length);
    if (!/^\d+$/.test(suffix)) continue;
    const sequence = Number.parseInt(suffix, 10);
    if (Number.isFinite(sequence) && sequence > maximum) maximum = sequence;
  }

  return maximum + 1;
}
