import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { MANUAL_SOURCE } from "../constants";
import { isIsoDate, todayInJakarta } from "../dates";
import type { Db } from "../db";
import type { DbExecutor } from "../db/executor";
import { auditLogs, walletTransfers, type WalletTransfer } from "../db/schema";
import { getWalletBalances, type WalletBalance } from "./balance";

export class WalletTransferError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

function normalizeBody(raw: unknown): unknown {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return raw;
  const record = raw as Record<string, unknown>;
  return {
    fromWalletId: record.fromWalletId ?? record.from_wallet_id,
    toWalletId: record.toWalletId ?? record.to_wallet_id,
    amount: record.amount,
    transferDate: record.transferDate ?? record.transfer_date,
    notes: record.notes,
  };
}

function parseInteger(value: unknown): unknown {
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return undefined;
    return Number(trimmed);
  }
  return value;
}

const uuidSchema = z.string().uuid("ID kantong tidak valid.");

export const createWalletTransferSchema = z.preprocess(
  normalizeBody,
  z.object({
    fromWalletId: uuidSchema,
    toWalletId: uuidSchema,
    amount: z.preprocess(
      parseInteger,
      z
        .number()
        .int("Nominal pindah saldo harus berupa bilangan bulat Rupiah.")
        .positive("Nominal pindah saldo harus lebih dari 0."),
    ),
    transferDate: z
      .string()
      .refine((value) => isIsoDate(value), "Tanggal pindah saldo harus berformat YYYY-MM-DD.")
      .optional(),
    notes: z.string().trim().max(1000).nullish(),
  }),
);

export type CreateWalletTransferInput = z.infer<typeof createWalletTransferSchema>;

export type WalletTransferView = {
  id: string;
  fromWalletId: string;
  fromWalletName: string;
  toWalletId: string;
  toWalletName: string;
  amount: number;
  transferDate: string;
  notes: string | null;
  createdAt: string;
};

export type WalletTransferResult = {
  transfer: WalletTransfer;
  wallets: WalletBalance[];
};

export function zodTransferDetails(error: z.ZodError): { path: string; message: string }[] {
  return error.issues.map((issue) => ({
    path: issue.path.join("."),
    message: issue.message,
  }));
}

export async function listWalletTransfers(executor: DbExecutor): Promise<WalletTransferView[]> {
  const [transferRows, walletRows] = await Promise.all([
    executor
      .select()
      .from(walletTransfers)
      .where(eq(walletTransfers.isDeleted, false))
      .orderBy(desc(walletTransfers.transferDate), desc(walletTransfers.createdAt)),
    getWalletBalances(executor),
  ]);

  const nameById = new Map(walletRows.map((wallet) => [wallet.id, wallet.holderName]));

  return transferRows.map((row) => ({
    id: row.id,
    fromWalletId: row.fromWalletId,
    fromWalletName: nameById.get(row.fromWalletId) ?? "Kantong",
    toWalletId: row.toWalletId,
    toWalletName: nameById.get(row.toWalletId) ?? "Kantong",
    amount: row.amount,
    transferDate: row.transferDate,
    notes: row.notes,
    createdAt: row.createdAt ? new Date(row.createdAt).toISOString() : new Date(0).toISOString(),
  }));
}

export async function createWalletTransfer(
  db: Db,
  input: CreateWalletTransferInput,
): Promise<WalletTransferResult> {
  if (input.fromWalletId === input.toWalletId) {
    throw new WalletTransferError(
      422,
      "SAME_WALLET",
      "Kantong asal dan kantong tujuan tidak boleh sama.",
    );
  }

  const transferDate = input.transferDate ?? todayInJakarta();
  const notes = input.notes?.trim() || null;

  return db.transaction(async (tx) => {
    const balances = await getWalletBalances(tx);
    const byId = new Map(balances.map((wallet) => [wallet.id, wallet]));

    const fromWallet = byId.get(input.fromWalletId);
    if (!fromWallet) {
      throw new WalletTransferError(400, "WALLET_NOT_FOUND", "Kantong asal tidak ditemukan.");
    }
    const toWallet = byId.get(input.toWalletId);
    if (!toWallet) {
      throw new WalletTransferError(400, "WALLET_NOT_FOUND", "Kantong tujuan tidak ditemukan.");
    }

    if (!fromWallet.isActive) {
      throw new WalletTransferError(
        422,
        "INACTIVE_WALLET",
        `Kantong ${fromWallet.holderName} sedang tidak aktif.`,
      );
    }
    if (!toWallet.isActive) {
      throw new WalletTransferError(
        422,
        "INACTIVE_WALLET",
        `Kantong ${toWallet.holderName} sedang tidak aktif.`,
      );
    }

    if (input.amount > fromWallet.balance) {
      throw new WalletTransferError(
        422,
        "INSUFFICIENT_BALANCE",
        `Saldo ${fromWallet.holderName} (${fromWallet.balance}) tidak mencukupi untuk pindah saldo ${input.amount}.`,
        {
          available: fromWallet.balance,
          requested: input.amount,
        },
      );
    }

    const fromBalanceBefore = fromWallet.balance;
    const fromBalanceAfter = fromBalanceBefore - input.amount;
    const toBalanceBefore = toWallet.balance;
    const toBalanceAfter = toBalanceBefore + input.amount;
    const now = new Date();

    const [transfer] = await tx
      .insert(walletTransfers)
      .values({
        fromWalletId: fromWallet.id,
        toWalletId: toWallet.id,
        amount: input.amount,
        transferDate,
        notes,
        isDeleted: false,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    await tx.insert(auditLogs).values({
      actor: "BENDAHARA",
      source: MANUAL_SOURCE,
      entityType: "WALLET_TRANSFER",
      entityId: transfer.id,
      action: "CREATE",
      payload: {
        from_wallet_id: transfer.fromWalletId,
        to_wallet_id: transfer.toWalletId,
        amount: transfer.amount,
        transfer_date: transfer.transferDate,
        from_balance_before: fromBalanceBefore,
        from_balance_after: fromBalanceAfter,
        to_balance_before: toBalanceBefore,
        to_balance_after: toBalanceAfter,
        actor: "BENDAHARA",
        notes: transfer.notes,
      },
    });

    const updatedWallets = await getWalletBalances(tx);
    return { transfer, wallets: updatedWallets };
  });
}

export async function softDeleteWalletTransfer(
  db: Db,
  transferId: string,
): Promise<WalletTransferResult> {
  if (!uuidSchema.safeParse(transferId).success) {
    throw new WalletTransferError(400, "INVALID_TRANSFER_ID", "ID pindah saldo tidak valid.");
  }

  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(walletTransfers)
      .where(eq(walletTransfers.id, transferId))
      .limit(1);

    if (!existing) {
      throw new WalletTransferError(
        404,
        "TRANSFER_NOT_FOUND",
        "Data pindah saldo tidak ditemukan.",
      );
    }
    if (existing.isDeleted) {
      throw new WalletTransferError(
        409,
        "TRANSFER_ALREADY_DELETED",
        "Pindah saldo ini sudah dibatalkan sebelumnya.",
      );
    }

    const balancesBefore = await getWalletBalances(tx);
    const byId = new Map(balancesBefore.map((wallet) => [wallet.id, wallet]));
    const fromBefore = byId.get(existing.fromWalletId)?.balance ?? 0;
    const toBefore = byId.get(existing.toWalletId)?.balance ?? 0;
    const fromAfter = fromBefore + existing.amount;
    const toAfter = toBefore - existing.amount;

    const [transfer] = await tx
      .update(walletTransfers)
      .set({ isDeleted: true, updatedAt: new Date() })
      .where(eq(walletTransfers.id, existing.id))
      .returning();

    await tx.insert(auditLogs).values({
      actor: "BENDAHARA",
      source: MANUAL_SOURCE,
      entityType: "WALLET_TRANSFER",
      entityId: existing.id,
      action: "DELETE",
      payload: {
        from_wallet_id: existing.fromWalletId,
        to_wallet_id: existing.toWalletId,
        amount: existing.amount,
        transfer_date: existing.transferDate,
        from_balance_before: fromBefore,
        from_balance_after: fromAfter,
        to_balance_before: toBefore,
        to_balance_after: toAfter,
        actor: "BENDAHARA",
        notes: existing.notes,
        softDeleted: true,
      },
    });

    const updatedWallets = await getWalletBalances(tx);
    return { transfer, wallets: updatedWallets };
  });
}
