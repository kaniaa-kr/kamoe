import { eq, or, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { MUNI_CASH_WALLET_ID } from "../lib/constants";
import * as schema from "../lib/db/schema";
import { auditLogs, members, transactions, walletTransfers, wallets } from "../lib/db/schema";

class DryRunRollback extends Error {
  constructor() {
    super("DRY_RUN_ROLLBACK");
  }
}

class BlockedRollback extends Error {
  readonly blockers: Record<string, number>;

  constructor(blockers: Record<string, number>) {
    super("Rollback diblokir karena kantong Muni (DANA) masih memiliki referensi.");
    this.blockers = blockers;
  }
}

function maskUrl(raw: string): string {
  try {
    const parsed = new URL(raw);
    if (parsed.password) parsed.password = "***";
    return parsed.toString();
  } catch {
    return "<invalid-url>";
  }
}

export type RollbackReport = {
  dryRun: boolean;
  status: "CLEAN" | "BLOCKED";
  blockers?: Record<string, number>;
  walletsAfter?: Array<{ id: string; holderName: string; channel: string; initialBalance: number }>;
  linkedTransactionsAfter?: number;
};

export async function runRollback3Wallets(
  databaseUrl: string,
  options: { dryRun: boolean },
): Promise<RollbackReport> {
  const client = postgres(databaseUrl, { max: 1 });
  const db = drizzle(client, { schema });

  let report: RollbackReport = {
    dryRun: options.dryRun,
    status: "BLOCKED",
  };

  try {
    await db
      .transaction(async (tx) => {
        const [muniDana] = await tx
          .select()
          .from(wallets)
          .where(eq(wallets.holderName, "Muni (DANA)"))
          .limit(1);

        if (!muniDana) {
          throw new Error("Kantong Muni (DANA) tidak ditemukan; tidak ada yang perlu di-rollback.");
        }

        const [
          [{ count: activeTransfersCount }],
          [{ count: allTransfersCount }],
          [{ count: txCount }],
          [{ count: memberHtmWalletCount }],
          [{ count: walletAuditCount }],
        ] = await Promise.all([
          tx
            .select({ count: sql<number>`count(*)::int` })
            .from(walletTransfers)
            .where(
              sql`${walletTransfers.isDeleted} = false AND (${walletTransfers.fromWalletId} = ${muniDana.id} OR ${walletTransfers.toWalletId} = ${muniDana.id})`,
            ),
          tx
            .select({ count: sql<number>`count(*)::int` })
            .from(walletTransfers)
            .where(
              or(
                eq(walletTransfers.fromWalletId, muniDana.id),
                eq(walletTransfers.toWalletId, muniDana.id),
              ),
            ),
          tx
            .select({ count: sql<number>`count(*)::int` })
            .from(transactions)
            .where(eq(transactions.walletId, muniDana.id)),
          tx
            .select({ count: sql<number>`count(*)::int` })
            .from(members)
            .where(eq(members.htmWalletId, muniDana.id)),
          tx
            .select({ count: sql<number>`count(*)::int` })
            .from(auditLogs)
            .where(
              sql`${auditLogs.entityType} = 'WALLET' OR ${auditLogs.payload}::text LIKE ${`%${muniDana.id}%`}`,
            ),
        ]);

        const blockers = {
          activeWalletTransfers: activeTransfersCount,
          allWalletTransfers: allTransfersCount,
          transactions: txCount,
          membersHtmWallet: memberHtmWalletCount,
          auditLogs: walletAuditCount,
        };

        if (Object.values(blockers).some((value) => value > 0)) {
          throw new BlockedRollback(blockers);
        }

        await tx.delete(wallets).where(eq(wallets.id, muniDana.id));

        await tx
          .update(wallets)
          .set({ holderName: "Muni" })
          .where(eq(wallets.id, MUNI_CASH_WALLET_ID));

        const remainingWallets = await tx
          .select({
            id: wallets.id,
            holderName: wallets.holderName,
            channel: wallets.channel,
            initialBalance: wallets.initialBalance,
          })
          .from(wallets);

        const [{ count: linkedTransactionsAfter }] = await tx
          .select({ count: sql<number>`count(*)::int` })
          .from(transactions)
          .where(eq(transactions.isDeleted, false));

        if (remainingWallets.length !== 2) {
          throw new Error(
            `Verifikasi rollback gagal: jumlah kantong setelah rollback ${remainingWallets.length}, harus 2.`,
          );
        }

        report = {
          dryRun: options.dryRun,
          status: "CLEAN",
          walletsAfter: remainingWallets,
          linkedTransactionsAfter,
        };

        if (options.dryRun) {
          throw new DryRunRollback();
        }
      })
      .catch((error) => {
        if (error instanceof DryRunRollback) return;
        if (error instanceof BlockedRollback) {
          report = {
            dryRun: options.dryRun,
            status: "BLOCKED",
            blockers: error.blockers,
          };
          return;
        }
        throw error;
      });
  } finally {
    await client.end();
  }

  return report;
}

if (import.meta.main) {
  const args = new Set(process.argv.slice(2));
  const dryRun = args.has("--dry-run");
  const apply = args.has("--apply");

  if (!dryRun && !apply) {
    console.error(
      "Gunakan --dry-run atau --apply. Contoh: bun run scripts/rollback-3-wallets.ts --dry-run",
    );
    process.exit(1);
  }

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.error("DATABASE_URL belum diset.");
    process.exit(1);
  }

  console.log(`Target DB: ${maskUrl(databaseUrl)} (${dryRun ? "DRY-RUN / ROLLBACK" : "APPLY"})`);
  const result = await runRollback3Wallets(databaseUrl, { dryRun });
  console.log(JSON.stringify(result, null, 2));
  if (result.status === "BLOCKED") {
    process.exit(1);
  }
}
