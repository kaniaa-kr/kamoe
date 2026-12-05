import { eq } from "drizzle-orm";
import type { WalletHolder } from "../../lib/constants";
import { auditLogs, members, transactions, wallets } from "../../lib/db/schema";
import { getTestDb } from "./db";

export type MemberInsert = typeof members.$inferInsert;

export async function insertMember(overrides: Partial<MemberInsert> = {}) {
  const db = getTestDb();
  const [member] = await db
    .insert(members)
    .values({
      name: "Anggota Uji",
      role: "peserta",
      division: null,
      htmStatus: "UNPAID",
      htmPaidAmount: 0,
      source: "MANUAL",
      ...overrides,
    })
    .returning();
  return member;
}

export async function getWallet(holderName: WalletHolder) {
  const db = getTestDb();
  const [wallet] = await db
    .select()
    .from(wallets)
    .where(eq(wallets.holderName, holderName))
    .limit(1);
  if (!wallet) {
    throw new Error(`Dompet ${holderName} tidak ditemukan.`);
  }
  return wallet;
}

export async function computeKasRiil(): Promise<number> {
  const db = getTestDb();
  const [walletRows, transactionRows] = await Promise.all([
    db.select().from(wallets),
    db.select().from(transactions).where(eq(transactions.isDeleted, false)),
  ]);

  const initial = walletRows.reduce((sum, wallet) => sum + wallet.initialBalance, 0);
  const debet = transactionRows
    .filter((transaction) => transaction.type === "DEBET")
    .reduce((sum, transaction) => sum + transaction.totalAmount, 0);
  const kredit = transactionRows
    .filter((transaction) => transaction.type === "KREDIT")
    .reduce((sum, transaction) => sum + transaction.totalAmount, 0);
  const adjustment = transactionRows
    .filter((transaction) => transaction.type === "ADJUSTMENT")
    .reduce((sum, transaction) => sum + transaction.totalAmount, 0);

  return initial + debet - kredit + adjustment;
}

export async function transactionAuditLogs(transactionId: string) {
  const db = getTestDb();
  return db.select().from(auditLogs).where(eq(auditLogs.entityId, transactionId));
}

export function jsonRequest(url: string, body: unknown, cookie?: string): Request {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (cookie) headers.cookie = cookie;
  return new Request(url, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
}

export function memberRouteContext(id: string) {
  return { params: Promise.resolve({ id }) };
}
