import { asc, desc, eq, inArray } from "drizzle-orm";
import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { budgetItems, transactionItems, transactions } from "@/lib/db/schema";
import { getAppSettings } from "@/lib/db/settings";
import { getWalletBalances } from "@/lib/wallets/balance";
import { listWalletTransfers } from "@/lib/wallets/transfers";
import {
  TransactionsClient,
  type BudgetItemView,
  type TransactionView,
} from "./transactions-client";

export const instant = false;

export const metadata = {
  title: "Transaksi",
};

export default async function TransactionsPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  await connection();
  const params = await searchParams;
  const tambah = Array.isArray(params.tambah) ? params.tambah[0] : params.tambah;

  const db = getDb();
  const settingsPromise = getAppSettings(db);
  const budgetRowsPromise = settingsPromise.then((settings) => {
    const phaseCode = Number.parseInt(settings.activePhaseCode, 10);
    return db
      .select()
      .from(budgetItems)
      .where(eq(budgetItems.phaseCode, phaseCode))
      .orderBy(asc(budgetItems.division), asc(budgetItems.itemName));
  });

  const [walletBalances, walletTransfers, budgetRows, transactionRows, itemRows] =
    await Promise.all([
      getWalletBalances(db),
      listWalletTransfers(db),
      budgetRowsPromise,
      db
        .select()
        .from(transactions)
        .where(eq(transactions.isDeleted, false))
        .orderBy(desc(transactions.transactionDate), desc(transactions.createdAt)),
      db
        .select()
        .from(transactionItems)
        .where(
          inArray(
            transactionItems.transactionId,
            db
              .select({ id: transactions.id })
              .from(transactions)
              .where(eq(transactions.isDeleted, false)),
          ),
        ),
    ]);

  const budgetViews: BudgetItemView[] = budgetRows.map((item) => ({
    id: item.id,
    division: item.division,
    itemName: item.itemName,
    totalBudget: item.totalBudget,
  }));

  const transactionViews: TransactionView[] = transactionRows.map((transaction) => ({
    id: transaction.id,
    transactionDate: transaction.transactionDate,
    eventDay: transaction.eventDay,
    type: transaction.type as TransactionView["type"],
    division: transaction.division,
    walletId: transaction.walletId,
    receiptCode: transaction.receiptCode,
    totalAmount: transaction.totalAmount,
    notes: transaction.notes,
    receiptImageUrls: transaction.receiptImageUrls,
    updatedAt: transaction.updatedAt
      ? transaction.updatedAt.toISOString()
      : new Date(0).toISOString(),
    items: itemRows
      .filter((item) => item.transactionId === transaction.id)
      .map((item) => ({
        id: item.id,
        description: item.description,
        qty: item.qty,
        unit: item.unit,
        unitPrice: item.unitPrice,
        subtotal: item.subtotal,
        budgetItemId: item.budgetItemId,
      })),
  }));

  return (
    <TransactionsClient
      wallets={walletBalances}
      walletTransfers={walletTransfers}
      budgetItems={budgetViews}
      initialTransactions={transactionViews}
      initialFormOpen={tambah === "1"}
    />
  );
}
