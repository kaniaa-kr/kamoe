import { createHash } from "node:crypto";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import type { Db } from "../db";
import { getAppSettings } from "../db/settings";
import {
  auditLogs,
  budgetItems,
  members,
  transactionItems,
  transactions,
  wallets,
} from "../db/schema";
import {
  IMPORT_SOURCE,
  MANUAL_SOURCE,
  SYSTEM_IMPORTER_ACTOR,
  WALLET_HOLDERS,
  type Division,
} from "../constants";
import { ImportError } from "./errors";
import { parseWorkbook } from "./parse-workbook";
import type { ImportPreview, ImportSummary, ParsedImport } from "./types";

export type RunImportInput = {
  db: Db;
  buffer: Buffer;
  fileName: string;
  initialBalanceMuni: number;
  initialBalanceRiri: number;
};

function countTransactions(parsed: ParsedImport) {
  const debet = parsed.transactions.filter((transaction) => transaction.type === "DEBET");
  const kredit = parsed.transactions.filter((transaction) => transaction.type === "KREDIT");
  return {
    debetCount: debet.length,
    debetTotal: debet.reduce((sum, transaction) => sum + transaction.totalAmount, 0),
    kreditHeaderCount: kredit.length,
    kreditItemCount: kredit.reduce((sum, transaction) => sum + transaction.items.length, 0),
    kreditTotal: kredit.reduce((sum, transaction) => sum + transaction.totalAmount, 0),
  };
}

export function buildPreview(parsed: ParsedImport): ImportPreview {
  return {
    members: {
      panitia: parsed.members.filter((member) => member.role === "panitia").length,
      peserta: parsed.members.filter((member) => member.role === "peserta").length,
    },
    budgetItems: {
      count: parsed.budgetItems.length,
      totalBudget: parsed.budgetItems.reduce((sum, item) => sum + item.totalBudget, 0),
      divisions: parsed.budgetDivisions,
    },
    transactions: countTransactions(parsed),
    initialBalance: parsed.initialBalance,
    duplicateReceiptCodes: 0,
  };
}

function buildSummary(
  parsed: ParsedImport,
  importBatchId: string,
  muni: number,
  riri: number,
): ImportSummary {
  const counts = countTransactions(parsed);
  return {
    importBatchId,
    members: {
      panitia: parsed.members.filter((member) => member.role === "panitia").length,
      peserta: parsed.members.filter((member) => member.role === "peserta").length,
    },
    budgetItems: {
      count: parsed.budgetItems.length,
      totalBudget: parsed.budgetItems.reduce((sum, item) => sum + item.totalBudget, 0),
      divisions: parsed.budgetDivisions,
    },
    wallets: {
      muniInitialBalance: muni,
      ririInitialBalance: riri,
      totalInitialBalance: muni + riri,
    },
    transactions: counts,
    kasRiil: muni + riri + counts.debetTotal - counts.kreditTotal,
    duplicateReceiptCodes: 0,
  };
}

export async function previewImport(db: Db, buffer: Buffer): Promise<ImportPreview> {
  const settings = await getAppSettings(db);
  const parsed = await parseWorkbook(buffer, {
    htmAmount: settings.htmAmount,
    activePhaseCode: settings.activePhaseCode,
  });
  return buildPreview(parsed);
}

export async function runImport(input: RunImportInput): Promise<ImportSummary> {
  const { db, buffer, fileName, initialBalanceMuni, initialBalanceRiri } = input;

  if (!Number.isInteger(initialBalanceMuni) || initialBalanceMuni < 0) {
    throw new ImportError(
      400,
      "INVALID_ALLOCATION",
      "initial_balance_muni harus bilangan bulat >= 0.",
    );
  }
  if (!Number.isInteger(initialBalanceRiri) || initialBalanceRiri < 0) {
    throw new ImportError(
      400,
      "INVALID_ALLOCATION",
      "initial_balance_riri harus bilangan bulat >= 0.",
    );
  }

  const settings = await getAppSettings(db);
  const parsed = await parseWorkbook(buffer, {
    htmAmount: settings.htmAmount,
    activePhaseCode: settings.activePhaseCode,
  });

  const allocationTotal = initialBalanceMuni + initialBalanceRiri;
  if (allocationTotal !== parsed.initialBalance) {
    throw new ImportError(
      400,
      "INVALID_ALLOCATION",
      `Alokasi initial_balance (${allocationTotal}) harus sama dengan saldo pembuka file (${parsed.initialBalance}).`,
      {
        expected: parsed.initialBalance,
        actual: allocationTotal,
        difference: allocationTotal - parsed.initialBalance,
      },
    );
  }

  const fileHash = createHash("sha256").update(buffer).digest("hex");
  const importBatchId = crypto.randomUUID();

  try {
    return await db.transaction(async (tx) => {
      const walletRows = await tx
        .select()
        .from(wallets)
        .where(inArray(wallets.holderName, [...WALLET_HOLDERS]));
      let muni = walletRows.find((wallet) => wallet.holderName === "Muni");
      let riri = walletRows.find((wallet) => wallet.holderName === "Riri");

      if (!muni) {
        [muni] = await tx
          .insert(wallets)
          .values({ holderName: "Muni", channel: "Cash", initialBalance: initialBalanceMuni })
          .returning();
      } else {
        await tx
          .update(wallets)
          .set({ initialBalance: initialBalanceMuni })
          .where(eq(wallets.id, muni.id));
        muni = { ...muni, initialBalance: initialBalanceMuni };
      }

      if (!riri) {
        [riri] = await tx
          .insert(wallets)
          .values({ holderName: "Riri", channel: "Cash", initialBalance: initialBalanceRiri })
          .returning();
      } else {
        await tx
          .update(wallets)
          .set({ initialBalance: initialBalanceRiri })
          .where(eq(wallets.id, riri.id));
        riri = { ...riri, initialBalance: initialBalanceRiri };
      }

      const previousImport = await tx
        .select({ batchId: transactions.importBatchId })
        .from(transactions)
        .where(eq(transactions.source, IMPORT_SOURCE))
        .orderBy(desc(transactions.createdAt))
        .limit(1);
      const previousBatchId = previousImport[0]?.batchId ?? null;

      const previousBudget = previousBatchId
        ? await tx
            .select()
            .from(budgetItems)
            .where(eq(budgetItems.importBatchId, previousBatchId))
            .orderBy(asc(budgetItems.createdAt), asc(budgetItems.id))
        : [];

      if (previousBudget.length > 0) {
        const conflictRows = await tx
          .select({
            id: transactions.id,
            receiptCode: transactions.receiptCode,
            transactionDate: transactions.transactionDate,
            totalAmount: transactions.totalAmount,
          })
          .from(transactions)
          .innerJoin(transactionItems, eq(transactionItems.transactionId, transactions.id))
          .where(
            and(
              eq(transactions.source, MANUAL_SOURCE),
              eq(transactions.isDeleted, false),
              inArray(
                transactionItems.budgetItemId,
                previousBudget.map((item) => item.id),
              ),
            ),
          );

        const conflicts = Array.from(new Map(conflictRows.map((row) => [row.id, row])).values());
        if (conflicts.length > 0) {
          throw new ImportError(
            409,
            "IMPORT_CONFLICT",
            "Impor ulang diblokir karena ada transaksi MANUAL yang masih menautkan pagu hasil impor sebelumnya.",
            { conflicts },
          );
        }
      }

      const existingMembers = await tx.select().from(members);
      const memberMap = new Map(
        existingMembers.map((member) => [`${member.role}:${member.name.toLowerCase()}`, member]),
      );

      for (const parsedMember of parsed.members) {
        const key = `${parsedMember.role}:${parsedMember.name.toLowerCase()}`;
        const existing = memberMap.get(key);
        const values = {
          name: parsedMember.name,
          role: parsedMember.role,
          division: parsedMember.division,
          htmStatus: parsedMember.htmStatus,
          htmPaidAmount: parsedMember.htmPaidAmount,
          htmPaidAt: parsedMember.htmPaidAt,
          htmPaymentMethod: parsedMember.htmPaymentMethod,
          htmReceiptNote: parsedMember.htmReceiptNote,
          rabes1Paid: parsedMember.rabes1Paid,
          rabes2Paid: parsedMember.rabes2Paid,
          ratekPaid: parsedMember.ratekPaid,
          source: IMPORT_SOURCE,
          importBatchId,
          updatedAt: new Date(),
        };

        if (existing) {
          await tx.update(members).set(values).where(eq(members.id, existing.id));
        } else {
          await tx.insert(members).values(values);
        }
      }

      if (previousBatchId && previousBudget.length !== parsed.budgetItems.length) {
        throw new ImportError(
          409,
          "BUDGET_STRUCTURE_CHANGED",
          "Jumlah item Dana Aman berubah. Penghapusan budget_items diblokir oleh aturan soft-delete; impor ulang dengan struktur berbeda memerlukan rekonsiliasi manual.",
        );
      }

      if (previousBatchId && previousBudget.length > 0) {
        for (let index = 0; index < parsed.budgetItems.length; index += 1) {
          const parsedItem = parsed.budgetItems[index];
          await tx
            .update(budgetItems)
            .set({
              phaseCode: parsedItem.phaseCode,
              division: parsedItem.division,
              itemName: parsedItem.itemName,
              qty: parsedItem.qty,
              unit: parsedItem.unit,
              unitPrice: parsedItem.unitPrice,
              totalBudget: parsedItem.totalBudget,
              source: IMPORT_SOURCE,
              importBatchId,
            })
            .where(eq(budgetItems.id, previousBudget[index].id));
        }
      } else {
        for (const parsedItem of parsed.budgetItems) {
          await tx.insert(budgetItems).values({
            phaseCode: parsedItem.phaseCode,
            division: parsedItem.division,
            itemName: parsedItem.itemName,
            qty: parsedItem.qty,
            unit: parsedItem.unit,
            unitPrice: parsedItem.unitPrice,
            totalBudget: parsedItem.totalBudget,
            source: IMPORT_SOURCE,
            importBatchId,
          });
        }
      }

      const previousTransactions = previousBatchId
        ? await tx
            .select()
            .from(transactions)
            .where(eq(transactions.importBatchId, previousBatchId))
            .orderBy(asc(transactions.createdAt), asc(transactions.id))
        : [];

      if (previousTransactions.length > 0) {
        await tx.delete(transactionItems).where(
          inArray(
            transactionItems.transactionId,
            previousTransactions.map((transaction) => transaction.id),
          ),
        );
      }

      for (let index = 0; index < parsed.transactions.length; index += 1) {
        const parsedTransaction = parsed.transactions[index];
        const existing = previousTransactions[index];
        const values = {
          transactionDate: parsedTransaction.transactionDate,
          eventDay: parsedTransaction.eventDay,
          type: parsedTransaction.type,
          division: parsedTransaction.division as Division,
          memberId: null,
          paymentType: null,
          receiptCode: parsedTransaction.receiptCode,
          walletId: muni.id,
          totalAmount: parsedTransaction.totalAmount,
          notes: null,
          source: IMPORT_SOURCE,
          importBatchId,
          isDeleted: false,
          updatedAt: new Date(),
        };

        let transactionId: string;
        if (existing) {
          await tx.update(transactions).set(values).where(eq(transactions.id, existing.id));
          transactionId = existing.id;
        } else {
          const [inserted] = await tx
            .insert(transactions)
            .values(values)
            .returning({ id: transactions.id });
          transactionId = inserted.id;
        }

        for (const item of parsedTransaction.items) {
          await tx.insert(transactionItems).values({
            transactionId,
            budgetItemId: null,
            description: item.description,
            qty: item.qty,
            unit: item.unit,
            unitPrice: item.unitPrice,
            subtotal: item.subtotal,
          });
        }
      }

      for (
        let index = parsed.transactions.length;
        index < previousTransactions.length;
        index += 1
      ) {
        await tx
          .update(transactions)
          .set({ isDeleted: true, updatedAt: new Date() })
          .where(eq(transactions.id, previousTransactions[index].id));
      }

      const summary = buildSummary(parsed, importBatchId, initialBalanceMuni, initialBalanceRiri);
      await tx.insert(auditLogs).values({
        actor: SYSTEM_IMPORTER_ACTOR,
        source: IMPORT_SOURCE,
        entityType: "IMPORT_BATCH",
        entityId: importBatchId,
        action: "IMPORT",
        payload: {
          fileName,
          fileHash,
          headerRows: parsed.headerRows,
          initialBalance: {
            muni: initialBalanceMuni,
            riri: initialBalanceRiri,
          },
          summary,
        },
      });

      return summary;
    });
  } catch (error) {
    if (error instanceof ImportError) throw error;
    const code = (error as { code?: string }).code;
    if (code === "23505") {
      throw new ImportError(
        409,
        "RECEIPT_CODE_CONFLICT",
        "Terjadi bentrok receipt_code saat impor ulang. Periksa kode kuitansi pada file.",
      );
    }
    throw error;
  }
}
