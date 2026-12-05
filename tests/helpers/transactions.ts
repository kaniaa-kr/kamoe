import { and, eq } from "drizzle-orm";
import type { WalletHolder } from "../../lib/constants";
import {
  budgetItems,
  transactionItems,
  transactions,
  walletTransfers,
  wallets,
  type BudgetItem,
  type Transaction,
} from "../../lib/db/schema";
import { getTestDb } from "./db";
import { getWallet } from "./members";

export type TransactionInsert = typeof transactions.$inferInsert;
export type TransactionItemInsert = typeof transactionItems.$inferInsert;

export async function setWalletBalance(holderName: WalletHolder, amount: number) {
  const db = getTestDb();
  const wallet = await getWallet(holderName);
  await db.update(wallets).set({ initialBalance: amount }).where(eq(wallets.id, wallet.id));
  return { ...wallet, initialBalance: amount };
}

export async function insertBudgetItem(
  overrides: Partial<typeof budgetItems.$inferInsert> = {},
): Promise<BudgetItem> {
  const db = getTestDb();
  const [item] = await db
    .insert(budgetItems)
    .values({
      phaseCode: 3,
      division: "Konsumsi",
      itemName: "Item Uji",
      qty: 1,
      unit: "Buah",
      unitPrice: 100_000,
      totalBudget: 100_000,
      source: "IMPORT",
      ...overrides,
    })
    .returning();
  return item;
}

export async function insertTransactionWithItems(
  header: Partial<TransactionInsert> & { walletId: string; totalAmount: number },
  items: Omit<TransactionItemInsert, "transactionId">[],
): Promise<{ transaction: Transaction; items: (typeof transactionItems.$inferSelect)[] }> {
  const db = getTestDb();
  const [transaction] = await db
    .insert(transactions)
    .values({
      transactionDate: "2026-12-01",
      eventDay: "Pra-Acara",
      type: "KREDIT",
      division: "Konsumsi",
      receiptCode: null,
      source: "IMPORT",
      isDeleted: false,
      ...header,
    })
    .returning();

  const itemRows =
    items.length > 0
      ? await db
          .insert(transactionItems)
          .values(items.map((item) => ({ ...item, transactionId: transaction.id })))
          .returning()
      : [];

  return { transaction, items: itemRows };
}

export async function walletSystemBalance(holderName: WalletHolder): Promise<number> {
  const db = getTestDb();
  const wallet = await getWallet(holderName);
  const [rows, transferRows] = await Promise.all([
    db
      .select()
      .from(transactions)
      .where(and(eq(transactions.walletId, wallet.id), eq(transactions.isDeleted, false))),
    db.select().from(walletTransfers).where(eq(walletTransfers.isDeleted, false)),
  ]);

  const afterTx = rows.reduce((sum, transaction) => {
    if (transaction.type === "DEBET") return sum + transaction.totalAmount;
    if (transaction.type === "KREDIT") return sum - transaction.totalAmount;
    return sum + transaction.totalAmount;
  }, wallet.initialBalance);

  return transferRows.reduce((sum, transfer) => {
    let next = sum;
    if (transfer.toWalletId === wallet.id) next += transfer.amount;
    if (transfer.fromWalletId === wallet.id) next -= transfer.amount;
    return next;
  }, afterTx);
}

export function transactionRouteContext(id: string) {
  return { params: Promise.resolve({ id }) };
}

export function patchRequest(url: string, body: unknown, cookie: string): Request {
  return new Request(url, {
    method: "PATCH",
    headers: { "content-type": "application/json", cookie },
    body: JSON.stringify(body),
  });
}

export function deleteRequest(url: string, cookie: string): Request {
  return new Request(url, { method: "DELETE", headers: { cookie } });
}
