import { createHash } from "node:crypto";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import type { Db } from "../db";
import type { DbExecutor } from "../db/executor";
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
  MUNI_CASH_WALLET_ID,
  SYSTEM_IMPORTER_ACTOR,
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
  initialBalanceMuniDana: number;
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
  muniDana: number,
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
      muniDanaInitialBalance: muniDana,
      ririInitialBalance: riri,
      totalInitialBalance: muni + muniDana + riri,
    },
    transactions: counts,
    kasRiil: muni + muniDana + riri + counts.debetTotal - counts.kreditTotal,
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

async function upsertWallet(
  executor: DbExecutor,
  holderName: string,
  channel: string,
  initialBalance: number,
  fixedId?: string,
): Promise<void> {
  const [existing] = await executor
    .select()
    .from(wallets)
    .where(eq(wallets.holderName, holderName))
    .limit(1);

  if (!existing) {
    await executor
      .insert(wallets)
      .values({
        ...(fixedId ? { id: fixedId } : {}),
        holderName,
        channel,
        initialBalance,
        isActive: true,
      })
      .onConflictDoNothing();
    return;
  }

  await executor
    .update(wallets)
    .set({ initialBalance, isActive: true })
    .where(eq(wallets.id, existing.id));
}

export async function runImport(input: RunImportInput): Promise<ImportSummary> {
  const { db, buffer, fileName, initialBalanceMuni, initialBalanceMuniDana, initialBalanceRiri } =
    input;

  if (!Number.isInteger(initialBalanceMuni) || initialBalanceMuni < 0) {
    throw new ImportError(
      400,
      "INVALID_ALLOCATION",
      "initial_balance_muni harus bilangan bulat >= 0.",
    );
  }
  if (!Number.isInteger(initialBalanceMuniDana) || initialBalanceMuniDana < 0) {
    throw new ImportError(
      400,
      "INVALID_ALLOCATION",
      "initial_balance_muni_dana harus bilangan bulat >= 0.",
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

  const allocationTotal = initialBalanceMuni + initialBalanceMuniDana + initialBalanceRiri;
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
      await upsertWallet(tx, "Muni (Tunai)", "Cash", initialBalanceMuni, MUNI_CASH_WALLET_ID);
      await upsertWallet(tx, "Muni (DANA)", "DANA", initialBalanceMuniDana);
      await upsertWallet(tx, "Riri", "Cash", initialBalanceRiri);

      const [muni] = await tx
        .select()
        .from(wallets)
        .where(eq(wallets.holderName, "Muni (Tunai)"))
        .limit(1);
      if (!muni) {
        throw new ImportError(
          500,
          "WALLET_MISSING",
          "Kantong Muni (Tunai) gagal disiapkan untuk impor.",
        );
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

      const [importedMembersAll, importedBudgetAll] = await Promise.all([
        tx.select({ id: members.id }).from(members).where(eq(members.source, IMPORT_SOURCE)),
        tx
          .select({ id: budgetItems.id })
          .from(budgetItems)
          .where(eq(budgetItems.source, IMPORT_SOURCE)),
      ]);

      if (importedMembersAll.length > 0 || importedBudgetAll.length > 0) {
        const importedMemberIds = new Set(importedMembersAll.map((member) => member.id));
        const importedBudgetIds = new Set(importedBudgetAll.map((item) => item.id));

        const manualTransactions = await tx
          .select()
          .from(transactions)
          .where(and(eq(transactions.source, MANUAL_SOURCE), eq(transactions.isDeleted, false)));

        const manualItems =
          manualTransactions.length > 0
            ? await tx
                .select()
                .from(transactionItems)
                .where(
                  inArray(
                    transactionItems.transactionId,
                    manualTransactions.map((transaction) => transaction.id),
                  ),
                )
            : [];

        const itemsByTransaction = new Map<string, typeof manualItems>();
        for (const item of manualItems) {
          const current = itemsByTransaction.get(item.transactionId) ?? [];
          current.push(item);
          itemsByTransaction.set(item.transactionId, current);
        }

        const conflicts = manualTransactions
          .filter((transaction) => {
            if (transaction.memberId && importedMemberIds.has(transaction.memberId)) return true;
            return (itemsByTransaction.get(transaction.id) ?? []).some(
              (item) => item.budgetItemId && importedBudgetIds.has(item.budgetItemId),
            );
          })
          .map((transaction) => ({
            id: transaction.id,
            tanggal: transaction.transactionDate,
            deskripsi:
              itemsByTransaction.get(transaction.id)?.[0]?.description ||
              transaction.notes ||
              transaction.division,
            jumlah: transaction.totalAmount,
            receiptCode: transaction.receiptCode,
          }));

        if (conflicts.length > 0) {
          throw new ImportError(
            409,
            "IMPORT_CONFLICT",
            "Impor ulang diblokir karena masih ada transaksi manual yang tertaut ke data hasil impor sebelumnya.",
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

      const summary = buildSummary(
        parsed,
        importBatchId,
        initialBalanceMuni,
        initialBalanceMuniDana,
        initialBalanceRiri,
      );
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
            muniDana: initialBalanceMuniDana,
            riri: initialBalanceRiri,
          },
          summary,
        },
      });

      return summary;
    });
  } catch (error) {
    if (error instanceof ImportError) {
      if (error.code === "IMPORT_CONFLICT") {
        const details = error.details as { conflicts?: unknown } | undefined;
        await db.insert(auditLogs).values({
          actor: SYSTEM_IMPORTER_ACTOR,
          source: IMPORT_SOURCE,
          entityType: "IMPORT_BATCH",
          entityId: importBatchId,
          action: "CONFLICT",
          payload: {
            fileName,
            fileHash,
            conflicts: details?.conflicts ?? [],
          },
        });
      }
      throw error;
    }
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
