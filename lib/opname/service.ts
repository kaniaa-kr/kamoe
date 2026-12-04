import { and, eq, inArray } from "drizzle-orm";
import type { Db } from "../db";
import type { DbExecutor } from "../db/executor";
import { auditLogs, transactionItems, transactions, wallets, type Transaction } from "../db/schema";
import { MANUAL_SOURCE, WALLET_HOLDERS, mapEventDay, type WalletHolder } from "../constants";
import { todayInJakarta } from "../dates";
import { OpnameError } from "./errors";
import type { OpnameRequest } from "./request";

export type OpnameWalletSummary = {
  walletId: string;
  holderName: WalletHolder;
  systemBalance: number;
  physicalAmount: number;
  bankAmount: number;
  actualAmount: number;
  difference: number;
  adjustmentTransactionId?: string;
};

export type OpnameResult = {
  sessionId: string;
  transactionDate: string;
  wallets: Record<WalletHolder, OpnameWalletSummary>;
  adjustments: Transaction[];
};

async function walletBalances(
  executor: DbExecutor,
): Promise<Map<string, { holderName: string; balance: number }>> {
  const walletRows = await executor
    .select()
    .from(wallets)
    .where(inArray(wallets.holderName, [...WALLET_HOLDERS]));

  const result = new Map<string, { holderName: string; balance: number }>();
  for (const wallet of walletRows) {
    result.set(wallet.id, { holderName: wallet.holderName, balance: wallet.initialBalance });
  }

  if (walletRows.length === 0) return result;

  const transactionRows = await executor
    .select()
    .from(transactions)
    .where(
      and(
        eq(transactions.isDeleted, false),
        inArray(
          transactions.walletId,
          walletRows.map((wallet) => wallet.id),
        ),
      ),
    );

  for (const transaction of transactionRows) {
    const entry = result.get(transaction.walletId);
    if (!entry) continue;
    if (transaction.type === "DEBET") entry.balance += transaction.totalAmount;
    else if (transaction.type === "KREDIT") entry.balance -= transaction.totalAmount;
    else entry.balance += transaction.totalAmount;
  }

  return result;
}

export async function runOpname(db: Db, input: OpnameRequest): Promise<OpnameResult> {
  const transactionDate = input.transactionDate ?? todayInJakarta();

  return db.transaction(async (tx) => {
    const balances = await walletBalances(tx);
    const byHolder = new Map<string, { id: string; balance: number }>();
    for (const [walletId, entry] of balances) {
      byHolder.set(entry.holderName, { id: walletId, balance: entry.balance });
    }

    const summaries = {} as Record<WalletHolder, OpnameWalletSummary>;
    for (const holder of WALLET_HOLDERS) {
      const wallet = byHolder.get(holder);
      if (!wallet) {
        throw new OpnameError(400, "WALLET_NOT_FOUND", `Dompet ${holder} tidak ditemukan.`);
      }
      const walletInput = input.wallets[holder];
      const actualAmount = walletInput.physicalAmount + walletInput.bankAmount;
      summaries[holder] = {
        walletId: wallet.id,
        holderName: holder,
        systemBalance: wallet.balance,
        physicalAmount: walletInput.physicalAmount,
        bankAmount: walletInput.bankAmount,
        actualAmount,
        difference: actualAmount - wallet.balance,
      };
    }

    for (const holder of WALLET_HOLDERS) {
      const summary = summaries[holder];
      if (summary.difference === 0) continue;
      const note = input.wallets[holder].notes?.trim() || input.reason?.trim() || "";
      if (!note) {
        throw new OpnameError(
          400,
          "REASON_REQUIRED",
          `Alasan opname wajib diisi untuk dompet ${holder} karena terdapat selisih.`,
          { holder, difference: summary.difference },
        );
      }
    }

    const sessionId = crypto.randomUUID();
    const adjustments: Transaction[] = [];

    for (const holder of WALLET_HOLDERS) {
      const summary = summaries[holder];
      if (summary.difference === 0) continue;

      const note = input.wallets[holder].notes?.trim() || input.reason?.trim() || "";
      const notes = `[${holder}] ${note}`;

      const [adjustment] = await tx
        .insert(transactions)
        .values({
          transactionDate,
          eventDay: mapEventDay(transactionDate),
          type: "ADJUSTMENT",
          division: "Bendahara",
          memberId: null,
          paymentType: null,
          receiptCode: null,
          receiptImageUrls: [],
          walletId: summary.walletId,
          totalAmount: summary.difference,
          notes,
          source: MANUAL_SOURCE,
          isDeleted: false,
          updatedAt: new Date(),
        })
        .returning();

      await tx.insert(transactionItems).values({
        transactionId: adjustment.id,
        budgetItemId: null,
        description: `Penyesuaian Opname: ${notes}`,
        qty: 1,
        unit: "Penyesuaian",
        unitPrice: summary.difference,
        subtotal: summary.difference,
      });

      await tx.insert(auditLogs).values({
        actor: "BENDAHARA",
        source: "OPNAME",
        entityType: "TRANSACTION",
        entityId: adjustment.id,
        action: "CREATE",
        payload: {
          type: "ADJUSTMENT",
          holderName: holder,
          walletId: summary.walletId,
          systemBalance: summary.systemBalance,
          actualAmount: summary.actualAmount,
          difference: summary.difference,
          notes,
          sessionId,
        },
      });

      summary.adjustmentTransactionId = adjustment.id;
      adjustments.push(adjustment);
    }

    await tx.insert(auditLogs).values({
      actor: "BENDAHARA",
      source: "OPNAME",
      entityType: "OPNAME_SESSION",
      entityId: sessionId,
      action: "OPNAME",
      payload: {
        transactionDate,
        reason: input.reason ?? null,
        wallets: {
          Muni: summaries.Muni,
          Riri: summaries.Riri,
        },
        adjustmentTransactionIds: adjustments.map((adjustment) => adjustment.id),
      },
    });

    return { sessionId, transactionDate, wallets: summaries, adjustments };
  });
}
