import { eq, inArray } from "drizzle-orm";
import type { Db } from "../db";
import { getAppSettings } from "../db/settings";
import {
  auditLogs,
  budgetItems,
  members,
  transactionItems,
  transactions,
  wallets,
  type Transaction,
  type TransactionItem,
} from "../db/schema";
import { DIVISIONS, MANUAL_SOURCE, mapEventDay, type Division } from "../constants";
import { syncMemberCache } from "../members/sync-cache";
import { TransactionError } from "./errors";
import { nextReceiptSequence, receiptPrefix } from "./receipt-code";
import type {
  CreateTransactionInput,
  TransactionItemInput,
  TransactionTypeInput,
  UpdateTransactionInput,
} from "./types";

export type TransactionResult = {
  transaction: Transaction;
  items: TransactionItem[];
  receiptAttempts: number;
};

type ComputedItem = {
  description: string;
  qty: number;
  unit: string;
  unitPrice: number;
  subtotal: number;
  budgetItemId: string | null;
};

function isUniqueViolation(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const candidate = error as {
    code?: string;
    cause?: { code?: string };
    message?: string;
  };
  return (
    candidate.code === "23505" ||
    candidate.cause?.code === "23505" ||
    /duplicate key value/i.test(candidate.message ?? "")
  );
}

function normalizeItems(items: TransactionItemInput[]): ComputedItem[] {
  if (!Array.isArray(items) || items.length === 0) {
    throw new TransactionError(
      400,
      "ITEMS_REQUIRED",
      "Transaksi wajib memiliki minimal satu baris item.",
    );
  }

  return items.map((item, index) => {
    const description = item.description?.trim();
    if (!description) {
      throw new TransactionError(
        400,
        "INVALID_ITEM_DESCRIPTION",
        `Deskripsi item baris ${index + 1} wajib diisi.`,
      );
    }

    if (!Number.isFinite(item.qty) || item.qty <= 0) {
      throw new TransactionError(
        400,
        "INVALID_QTY",
        `Qty item baris ${index + 1} harus lebih besar dari 0.`,
      );
    }
    if (item.qty > 99_999_999.99) {
      throw new TransactionError(
        400,
        "INVALID_QTY",
        `Qty item baris ${index + 1} melebihi batas NUMERIC(10,2).`,
      );
    }
    if (!Number.isInteger(item.unitPrice)) {
      throw new TransactionError(
        400,
        "INVALID_UNIT_PRICE",
        `Harga satuan item baris ${index + 1} harus berupa bilangan bulat Rupiah.`,
      );
    }
    if (item.unitPrice < 0) {
      throw new TransactionError(
        400,
        "INVALID_UNIT_PRICE",
        `Harga satuan item baris ${index + 1} tidak boleh negatif untuk transaksi DEBET/KREDIT.`,
      );
    }

    const qty = Math.round(item.qty * 100) / 100;
    const subtotal = Math.round(qty * item.unitPrice);
    if (!Number.isSafeInteger(subtotal)) {
      throw new TransactionError(
        400,
        "INVALID_SUBTOTAL",
        `Subtotal item baris ${index + 1} melebihi batas bilangan aman.`,
      );
    }

    return {
      description,
      qty,
      unit: item.unit?.trim() || "Buah",
      unitPrice: item.unitPrice,
      subtotal,
      budgetItemId: item.budgetItemId ?? null,
    };
  });
}

function resolveDivision(type: TransactionTypeInput, division?: string): Division {
  if (type === "DEBET") return "Bendahara";
  if (!division || !DIVISIONS.includes(division as Division)) {
    throw new TransactionError(
      400,
      "INVALID_DIVISION",
      `Bidang KREDIT wajib salah satu dari: ${DIVISIONS.join(", ")}.`,
    );
  }
  return division as Division;
}

function validateReceiptImageUrls(urls: string[]): string[] {
  return urls.map((url) => {
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      throw new TransactionError(400, "INVALID_RECEIPT_URL", `URL bukti tidak valid: ${url}`);
    }
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      throw new TransactionError(
        400,
        "INVALID_RECEIPT_URL",
        `URL bukti harus menggunakan protokol http atau https: ${url}`,
      );
    }
    return url;
  });
}

async function resolveWalletId(
  executor: Parameters<typeof syncMemberCache>[0],
  input: Pick<CreateTransactionInput, "walletId" | "walletHolder">,
): Promise<string> {
  if (!input.walletId && !input.walletHolder) {
    throw new TransactionError(
      400,
      "WALLET_REQUIRED",
      "Pilih kantong kas sebelum menyimpan transaksi.",
    );
  }

  const [wallet] = input.walletId
    ? await executor.select().from(wallets).where(eq(wallets.id, input.walletId)).limit(1)
    : await executor
        .select()
        .from(wallets)
        .where(eq(wallets.holderName, input.walletHolder as string))
        .limit(1);

  if (!wallet) {
    throw new TransactionError(400, "INVALID_WALLET", "Kantong yang dipilih tidak ditemukan.");
  }
  if (!wallet.isActive) {
    throw new TransactionError(400, "INACTIVE_WALLET", "Kantong yang dipilih sedang tidak aktif.");
  }
  return wallet.id;
}

async function validateBudgetLinks(
  executor: Parameters<typeof syncMemberCache>[0],
  type: TransactionTypeInput,
  items: ComputedItem[],
): Promise<void> {
  if (type === "DEBET") {
    const linked = items.find((item) => item.budgetItemId !== null);
    if (linked) {
      throw new TransactionError(
        400,
        "DEBET_BUDGET_NOT_ALLOWED",
        "Transaksi DEBET tidak boleh menautkan budget_item_id.",
      );
    }
    return;
  }

  const budgetIds = Array.from(
    new Set(items.map((item) => item.budgetItemId).filter((id): id is string => id !== null)),
  );
  if (budgetIds.length === 0) return;

  const rows = await executor
    .select({ id: budgetItems.id })
    .from(budgetItems)
    .where(inArray(budgetItems.id, budgetIds));
  const found = new Set(rows.map((row) => row.id));
  const missing = budgetIds.filter((id) => !found.has(id));
  if (missing.length > 0) {
    throw new TransactionError(
      400,
      "BUDGET_ITEM_NOT_FOUND",
      "Item Dana Aman yang ditautkan tidak ditemukan.",
      { missing },
    );
  }
}

async function validateDebetMember(
  executor: Parameters<typeof syncMemberCache>[0],
  input: CreateTransactionInput,
): Promise<void> {
  if (input.type !== "DEBET" || !input.memberId) return;
  const [member] = await executor
    .select({ id: members.id })
    .from(members)
    .where(eq(members.id, input.memberId))
    .limit(1);
  if (!member) {
    throw new TransactionError(400, "MEMBER_NOT_FOUND", "Anggota yang ditautkan tidak ditemukan.");
  }
}

async function insertAudit(
  executor: Parameters<typeof syncMemberCache>[0],
  transaction: Transaction,
  action: "CREATE" | "UPDATE",
  payload: Record<string, unknown>,
) {
  await executor.insert(auditLogs).values({
    actor: "BENDAHARA",
    source: MANUAL_SOURCE,
    entityType: "TRANSACTION",
    entityId: transaction.id,
    action,
    payload,
  });
}

async function insertTransactionRows(
  executor: Parameters<typeof syncMemberCache>[0],
  input: CreateTransactionInput,
  items: ComputedItem[],
  receiptCode: string | null,
  receiptAttempts: number,
): Promise<TransactionResult> {
  const walletId = await resolveWalletId(executor, input);
  await validateBudgetLinks(executor, input.type, items);
  await validateDebetMember(executor, input);

  const division = resolveDivision(input.type, input.division);
  const totalAmount = items.reduce((sum, item) => sum + item.subtotal, 0);
  const receiptImageUrls = validateReceiptImageUrls(input.receiptImageUrls ?? []);
  const now = new Date();

  const [transaction] = await executor
    .insert(transactions)
    .values({
      transactionDate: input.transactionDate,
      eventDay: mapEventDay(input.transactionDate),
      type: input.type,
      division,
      memberId: input.type === "DEBET" ? (input.memberId ?? null) : null,
      paymentType: input.type === "DEBET" ? (input.paymentType ?? null) : null,
      receiptCode,
      receiptImageUrls,
      walletId,
      totalAmount,
      notes: input.notes?.trim() || null,
      source: MANUAL_SOURCE,
      isDeleted: false,
      createdAt: now,
      updatedAt: now,
    })
    .returning();

  const itemRows = await executor
    .insert(transactionItems)
    .values(
      items.map((item) => ({
        transactionId: transaction.id,
        budgetItemId: item.budgetItemId,
        description: item.description,
        qty: item.qty,
        unit: item.unit,
        unitPrice: item.unitPrice,
        subtotal: item.subtotal,
      })),
    )
    .returning();

  await insertAudit(executor, transaction, "CREATE", {
    type: transaction.type,
    division: transaction.division,
    walletId,
    totalAmount,
    receiptCode,
    receiptAttempts,
    itemCount: itemRows.length,
    items: itemRows.map((item) => ({
      description: item.description,
      qty: item.qty,
      unitPrice: item.unitPrice,
      subtotal: item.subtotal,
      budgetItemId: item.budgetItemId,
    })),
  });

  if (transaction.type === "DEBET" && transaction.memberId) {
    await syncMemberCache(executor, transaction.memberId);
  }

  return { transaction, items: itemRows, receiptAttempts };
}

export async function createTransaction(
  db: Db,
  input: CreateTransactionInput,
): Promise<TransactionResult> {
  const items = normalizeItems(input.items);
  const isKredit = input.type === "KREDIT";
  const manualReceiptCode = Boolean(input.manualReceiptCode);
  const manualCode = input.receiptCode?.trim() ?? "";

  if (isKredit && manualReceiptCode && !manualCode) {
    throw new TransactionError(
      400,
      "RECEIPT_CODE_REQUIRED",
      "Nomor nota manual wajib diisi saat toggle input manual aktif.",
    );
  }

  const maxAttempts = isKredit && !manualReceiptCode ? 3 : 1;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return await db.transaction(async (tx) => {
        const settings = await getAppSettings(tx);
        let receiptCode: string | null = null;

        if (isKredit) {
          if (manualReceiptCode) {
            receiptCode = manualCode;
          } else {
            const next = await nextReceiptSequence(
              tx,
              resolveDivision(input.type, input.division),
              settings.activePhaseCode,
            );
            receiptCode = `${receiptPrefix(
              resolveDivision(input.type, input.division),
              settings.activePhaseCode,
            )}${next + attempt - 1}`;
          }
        }

        return insertTransactionRows(tx, input, items, receiptCode, attempt);
      });
    } catch (error) {
      if (!isUniqueViolation(error) || !isKredit) throw error;

      if (manualReceiptCode) {
        throw new TransactionError(
          409,
          "RECEIPT_CODE_CONFLICT",
          "Nomor nota manual sudah digunakan. Gunakan nomor lain.",
        );
      }
      if (attempt === maxAttempts) {
        throw new TransactionError(
          409,
          "RECEIPT_CODE_CONFLICT",
          "Gagal generate nomor nota, coba lagi",
        );
      }
    }
  }

  throw new TransactionError(409, "RECEIPT_CODE_CONFLICT", "Gagal generate nomor nota, coba lagi");
}

export async function updateTransaction(
  db: Db,
  transactionId: string,
  input: UpdateTransactionInput,
): Promise<TransactionResult> {
  const items = normalizeItems(input.items);

  try {
    return await db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(transactions)
        .where(eq(transactions.id, transactionId))
        .limit(1);

      if (!existing) {
        throw new TransactionError(404, "TRANSACTION_NOT_FOUND", "Transaksi tidak ditemukan.");
      }
      if (existing.isDeleted) {
        throw new TransactionError(
          409,
          "TRANSACTION_DELETED",
          "Transaksi yang sudah dihapus tidak dapat diedit.",
        );
      }
      if (existing.type === "ADJUSTMENT") {
        throw new TransactionError(
          400,
          "ADJUSTMENT_NOT_EDITABLE",
          "Transaksi ADJUSTMENT hanya dapat dibuat melalui Opname Kas.",
        );
      }
      if (input.type !== existing.type) {
        throw new TransactionError(
          400,
          "TYPE_IMMUTABLE",
          "Tipe transaksi tidak dapat diubah setelah tersimpan.",
        );
      }

      const existingTime = existing.updatedAt ? new Date(existing.updatedAt).getTime() : 0;
      const inputTime = new Date(input.updatedAt).getTime();
      if (!Number.isFinite(inputTime) || inputTime !== existingTime) {
        throw new TransactionError(
          409,
          "OPTIMISTIC_CONCURRENCY",
          "Transaksi sudah berubah di tab lain. Muat ulang data sebelum menyimpan.",
          { expectedUpdatedAt: existing.updatedAt, receivedUpdatedAt: input.updatedAt },
        );
      }

      let receiptCode = existing.receiptCode;
      if (existing.receiptCode !== null) {
        const requested = input.receiptCode?.trim();
        if (requested && requested !== existing.receiptCode) {
          throw new TransactionError(
            409,
            "RECEIPT_CODE_IMMUTABLE",
            "Nomor nota yang sudah tersimpan tidak dapat diubah.",
          );
        }
      } else if (input.type === "KREDIT" && input.manualReceiptCode) {
        const requested = input.receiptCode?.trim();
        if (!requested) {
          throw new TransactionError(
            400,
            "RECEIPT_CODE_REQUIRED",
            "Nomor nota manual wajib diisi saat toggle input manual aktif.",
          );
        }
        receiptCode = requested;
      }

      const walletId = await resolveWalletId(tx, input);
      await validateBudgetLinks(tx, input.type, items);
      await validateDebetMember(tx, input);

      const division = resolveDivision(input.type, input.division);
      const totalAmount = items.reduce((sum, item) => sum + item.subtotal, 0);
      const receiptImageUrls = validateReceiptImageUrls(input.receiptImageUrls ?? []);
      const now = new Date();

      const [transaction] = await tx
        .update(transactions)
        .set({
          transactionDate: input.transactionDate,
          eventDay: mapEventDay(input.transactionDate),
          division,
          memberId: input.type === "DEBET" ? (input.memberId ?? null) : null,
          paymentType: input.type === "DEBET" ? (input.paymentType ?? null) : null,
          receiptCode,
          receiptImageUrls,
          walletId,
          totalAmount,
          notes: input.notes?.trim() || null,
          updatedAt: now,
        })
        .where(eq(transactions.id, existing.id))
        .returning();

      await tx.delete(transactionItems).where(eq(transactionItems.transactionId, existing.id));
      const itemRows = await tx
        .insert(transactionItems)
        .values(
          items.map((item) => ({
            transactionId: existing.id,
            budgetItemId: item.budgetItemId,
            description: item.description,
            qty: item.qty,
            unit: item.unit,
            unitPrice: item.unitPrice,
            subtotal: item.subtotal,
          })),
        )
        .returning();

      await insertAudit(tx, transaction, "UPDATE", {
        previousReceiptCode: existing.receiptCode,
        receiptCode,
        totalAmount,
        itemCount: itemRows.length,
        receiptImageUrls,
      });

      if (transaction.type === "DEBET" && transaction.memberId) {
        await syncMemberCache(tx, transaction.memberId);
      }
      if (
        existing.type === "DEBET" &&
        existing.memberId &&
        existing.memberId !== transaction.memberId
      ) {
        await syncMemberCache(tx, existing.memberId);
      }

      return { transaction, items: itemRows, receiptAttempts: 1 };
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new TransactionError(
        409,
        "RECEIPT_CODE_CONFLICT",
        "Nomor nota sudah digunakan. Gunakan nomor lain.",
      );
    }
    throw error;
  }
}

export async function softDeleteTransaction(db: Db, transactionId: string): Promise<Transaction> {
  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(transactions)
      .where(eq(transactions.id, transactionId))
      .limit(1);

    if (!existing) {
      throw new TransactionError(404, "TRANSACTION_NOT_FOUND", "Transaksi tidak ditemukan.");
    }
    if (existing.isDeleted) {
      throw new TransactionError(
        409,
        "TRANSACTION_ALREADY_DELETED",
        "Transaksi ini sudah dihapus.",
      );
    }

    const [transaction] = await tx
      .update(transactions)
      .set({ isDeleted: true, updatedAt: new Date() })
      .where(eq(transactions.id, existing.id))
      .returning();

    await tx.insert(auditLogs).values({
      actor: "BENDAHARA",
      source: MANUAL_SOURCE,
      entityType: "TRANSACTION",
      entityId: existing.id,
      action: "DELETE",
      payload: {
        softDeleted: true,
        receiptCode: existing.receiptCode,
        type: existing.type,
        division: existing.division,
        totalAmount: existing.totalAmount,
      },
    });

    if (existing.memberId) {
      await syncMemberCache(tx, existing.memberId);
    }

    return transaction;
  });
}
