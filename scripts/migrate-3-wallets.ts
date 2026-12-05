import { eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { MUNI_CASH_WALLET_ID } from "../lib/constants";
import * as schema from "../lib/db/schema";
import { transactions, walletTransfers, wallets } from "../lib/db/schema";
import { getWalletBalances } from "../lib/wallets/balance";

class DryRunRollback extends Error {
  constructor() {
    super("DRY_RUN_ROLLBACK");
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

export async function runMigrate3Wallets(databaseUrl: string, options: { dryRun: boolean }) {
  const client = postgres(databaseUrl, { max: 1 });
  const db = drizzle(client, { schema });

  let report: {
    dryRun: boolean;
    activeTransfersBefore: number;
    wallets: Array<{
      id: string;
      holderName: string;
      channel: string;
      isActive: boolean;
      balance: number;
    }>;
    totalBalance: number;
    linkedTransactions: number;
  } | null = null;

  try {
    await db
      .transaction(async (tx) => {
        const [{ count: activeTransferCount }] = await tx
          .select({ count: sql<number>`count(*)::int` })
          .from(walletTransfers)
          .where(eq(walletTransfers.isDeleted, false));

        if (activeTransferCount !== 0) {
          throw new Error(
            `Migrasi dibatalkan: ditemukan ${activeTransferCount} wallet_transfers aktif (wajib 0).`,
          );
        }

        const [muni] = await tx
          .select()
          .from(wallets)
          .where(eq(wallets.id, MUNI_CASH_WALLET_ID))
          .limit(1);

        if (!muni) {
          throw new Error(`Kantong Muni dengan ID tetap ${MUNI_CASH_WALLET_ID} tidak ditemukan.`);
        }

        if (muni.holderName !== "Muni (Tunai)") {
          if (muni.holderName !== "Muni") {
            throw new Error(
              `Nama kantong ID ${MUNI_CASH_WALLET_ID} adalah "${muni.holderName}", bukan "Muni".`,
            );
          }
          await tx
            .update(wallets)
            .set({ holderName: "Muni (Tunai)", channel: "Cash", isActive: true })
            .where(eq(wallets.id, MUNI_CASH_WALLET_ID));
        }

        const [existingDana] = await tx
          .select()
          .from(wallets)
          .where(eq(wallets.holderName, "Muni (DANA)"))
          .limit(1);

        if (!existingDana) {
          await tx.insert(wallets).values({
            holderName: "Muni (DANA)",
            channel: "DANA",
            initialBalance: 0,
            isActive: true,
          });
        }

        const [riri] = await tx
          .select()
          .from(wallets)
          .where(eq(wallets.holderName, "Riri"))
          .limit(1);

        if (!riri || riri.channel !== "Cash") {
          throw new Error("Kantong Riri (channel Cash) tidak ditemukan atau berubah.");
        }

        const balances = await getWalletBalances(tx);
        const [{ count: linkedTransactions }] = await tx
          .select({ count: sql<number>`count(*)::int` })
          .from(transactions)
          .where(eq(transactions.isDeleted, false));

        report = {
          dryRun: options.dryRun,
          activeTransfersBefore: activeTransferCount,
          wallets: balances.map((wallet) => ({
            id: wallet.id,
            holderName: wallet.holderName,
            channel: wallet.channel,
            isActive: wallet.isActive,
            balance: wallet.balance,
          })),
          totalBalance: balances.reduce((sum, wallet) => sum + wallet.balance, 0),
          linkedTransactions,
        };

        if (options.dryRun) {
          throw new DryRunRollback();
        }
      })
      .catch((error) => {
        if (error instanceof DryRunRollback) return;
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
      "Gunakan --dry-run atau --apply. Contoh: bun run scripts/migrate-3-wallets.ts --dry-run",
    );
    process.exit(1);
  }

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.error("DATABASE_URL belum diset.");
    process.exit(1);
  }

  console.log(`Target DB: ${maskUrl(databaseUrl)} (${dryRun ? "DRY-RUN / ROLLBACK" : "APPLY"})`);
  const result = await runMigrate3Wallets(databaseUrl, { dryRun });
  console.log(JSON.stringify(result, null, 2));
}
