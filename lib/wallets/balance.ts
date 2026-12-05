import { eq } from "drizzle-orm";
import type { DbExecutor } from "../db/executor";
import { transactions, walletTransfers, wallets } from "../db/schema";
import { WALLET_HOLDERS } from "../constants";

export type WalletBalance = {
  id: string;
  holderName: string;
  channel: string;
  isActive: boolean;
  initialBalance: number;
  balance: number;
};

const WALLET_ORDER = new Map<string, number>(
  WALLET_HOLDERS.map((holderName, index) => [holderName, index]),
);

export function sortWallets<T extends { holderName: string }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => {
    const orderA = WALLET_ORDER.get(a.holderName) ?? Number.MAX_SAFE_INTEGER;
    const orderB = WALLET_ORDER.get(b.holderName) ?? Number.MAX_SAFE_INTEGER;
    if (orderA !== orderB) return orderA - orderB;
    return a.holderName.localeCompare(b.holderName);
  });
}

/**
 * Saldo per kantong:
 * initial_balance + DEBET - KREDIT + ADJUSTMENT + transfer masuk - transfer keluar.
 * Hanya transaksi dan transfer aktif (is_deleted = FALSE) yang dihitung.
 */
export async function getWalletBalances(executor: DbExecutor): Promise<WalletBalance[]> {
  const [walletRows, transactionRows, transferRows] = await Promise.all([
    executor.select().from(wallets),
    executor.select().from(transactions).where(eq(transactions.isDeleted, false)),
    executor.select().from(walletTransfers).where(eq(walletTransfers.isDeleted, false)),
  ]);

  const balanceById = new Map<string, number>(
    walletRows.map((wallet) => [wallet.id, wallet.initialBalance]),
  );

  for (const transaction of transactionRows) {
    const current = balanceById.get(transaction.walletId);
    if (current === undefined) continue;
    if (transaction.type === "KREDIT") {
      balanceById.set(transaction.walletId, current - transaction.totalAmount);
    } else {
      balanceById.set(transaction.walletId, current + transaction.totalAmount);
    }
  }

  for (const transfer of transferRows) {
    const from = balanceById.get(transfer.fromWalletId);
    const to = balanceById.get(transfer.toWalletId);
    if (from !== undefined) balanceById.set(transfer.fromWalletId, from - transfer.amount);
    if (to !== undefined) balanceById.set(transfer.toWalletId, to + transfer.amount);
  }

  return sortWallets(
    walletRows.map((wallet) => ({
      id: wallet.id,
      holderName: wallet.holderName,
      channel: wallet.channel,
      isActive: wallet.isActive,
      initialBalance: wallet.initialBalance,
      balance: balanceById.get(wallet.id) ?? wallet.initialBalance,
    })),
  );
}
