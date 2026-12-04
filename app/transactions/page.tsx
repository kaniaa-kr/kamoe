import { asc, desc, eq, inArray } from "drizzle-orm";
import { connection } from "next/server";
import { AppHeader } from "@/components/app-header";
import { getDb } from "@/lib/db";
import { budgetItems, transactionItems, transactions, wallets } from "@/lib/db/schema";
import { getAppSettings } from "@/lib/db/settings";
import {
  TransactionsClient,
  type BudgetItemView,
  type TransactionView,
  type WalletView,
} from "./transactions-client";

export const instant = false;

export const metadata = {
  title: "Buku Kas & Transaksi",
};

export default async function TransactionsPage() {
  await connection();
  const db = getDb();
  const settings = await getAppSettings(db);
  const phaseCode = Number.parseInt(settings.activePhaseCode, 10);

  const [walletRows, budgetRows, transactionRows] = await Promise.all([
    db.select().from(wallets).orderBy(asc(wallets.holderName)),
    db
      .select()
      .from(budgetItems)
      .where(eq(budgetItems.phaseCode, phaseCode))
      .orderBy(asc(budgetItems.division), asc(budgetItems.itemName)),
    db
      .select()
      .from(transactions)
      .where(eq(transactions.isDeleted, false))
      .orderBy(desc(transactions.transactionDate), desc(transactions.createdAt)),
  ]);

  const itemRows =
    transactionRows.length > 0
      ? await db
          .select()
          .from(transactionItems)
          .where(
            inArray(
              transactionItems.transactionId,
              transactionRows.map((transaction) => transaction.id),
            ),
          )
      : [];

  const walletViews: WalletView[] = walletRows.map((wallet) => ({
    id: wallet.id,
    holderName: wallet.holderName,
    channel: wallet.channel,
  }));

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
    <main className="flex flex-1 flex-col">
      <AppHeader active="transactions" />

      <div className="mx-auto w-full max-w-6xl flex-1 px-5 py-8 sm:py-10">
        <div className="mb-7">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-emerald-700">
            Fase {settings.activePhaseCode} · Buku Kas
          </p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight text-zinc-950 sm:text-3xl">
            Transaksi multi-item
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-zinc-500">
            Catat KREDIT pengeluaran atau DEBET pemasukan. Nomor nota KREDIT dibuat otomatis dari
            kode fase aktif dan tidak pernah berubah setelah tersimpan.
          </p>
        </div>

        <TransactionsClient
          wallets={walletViews}
          budgetItems={budgetViews}
          initialTransactions={transactionViews}
          activePhaseCode={settings.activePhaseCode}
        />
      </div>
    </main>
  );
}
