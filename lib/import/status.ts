import { and, count, desc, eq } from "drizzle-orm";
import type { Db } from "../db";
import { auditLogs, members, transactions } from "../db/schema";
import { IMPORT_SOURCE } from "../constants";

export type ImportStatus = {
  /** True jika sudah ada data hasil impor di database. */
  isFilled: boolean;
  /** Waktu impor terakhir yang berhasil, atau null jika belum pernah. */
  lastImportAt: string | null;
  memberCounts: {
    panitia: number;
    peserta: number;
  };
  transactionCount: {
    active: number;
    deleted: number;
  };
};

export async function getImportStatus(db: Db): Promise<ImportStatus> {
  const [memberRows, activeRows, deletedRows, lastImportRows] = await Promise.all([
    db.select({ role: members.role, total: count() }).from(members).groupBy(members.role),
    db.select({ total: count() }).from(transactions).where(eq(transactions.isDeleted, false)),
    db.select({ total: count() }).from(transactions).where(eq(transactions.isDeleted, true)),
    db
      .select({ createdAt: auditLogs.createdAt })
      .from(auditLogs)
      .where(
        and(
          eq(auditLogs.entityType, "IMPORT_BATCH"),
          eq(auditLogs.action, "IMPORT"),
          eq(auditLogs.source, IMPORT_SOURCE),
        ),
      )
      .orderBy(desc(auditLogs.createdAt))
      .limit(1),
  ]);

  const panitia = memberRows.find((row) => row.role === "panitia")?.total ?? 0;
  const peserta = memberRows.find((row) => row.role === "peserta")?.total ?? 0;
  const active = activeRows[0]?.total ?? 0;
  const deleted = deletedRows[0]?.total ?? 0;
  const lastImport = lastImportRows[0]?.createdAt ?? null;

  return {
    isFilled: panitia + peserta > 0 || active + deleted > 0,
    lastImportAt: lastImport ? new Date(lastImport).toISOString() : null,
    memberCounts: { panitia, peserta },
    transactionCount: { active, deleted },
  };
}
