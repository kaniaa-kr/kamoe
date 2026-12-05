import { and, eq } from "drizzle-orm";
import type { Db } from "../db";
import { getAppSettings } from "../db/settings";
import { auditLogs, members, transactions, type Member, type Transaction } from "../db/schema";
import type { WalletHolder } from "../constants";
import { MemberError } from "./errors";
import { htmDescription, insertMemberDebet } from "./debet";
import { syncMemberCache } from "./sync-cache";
import { resolveWallet } from "./wallets";
import type { HtmPaymentMethod, HtmPaymentMode } from "./constants";

export type { HtmPaymentMethod, HtmPaymentMode } from "./constants";

export type RecordHtmPaymentInput = {
  memberId: string;
  mode?: HtmPaymentMode;
  amount?: number;
  walletId?: string;
  walletHolder?: WalletHolder;
  paymentMethod: HtmPaymentMethod;
  transactionDate: string;
  receiptImageUrls?: string[];
  notes?: string;
};

export type ConfirmPendingHtmInput = {
  memberId: string;
  walletId?: string;
  walletHolder?: WalletHolder;
  paymentMethod: HtmPaymentMethod;
  transactionDate: string;
  receiptImageUrls?: string[];
  notes?: string;
};

export type ResetPendingHtmInput = {
  memberId: string;
  reason: string;
};

export type MemberTransactionResult = {
  member: Member;
  transaction: Transaction;
};

async function findMember(executor: Parameters<typeof syncMemberCache>[0], memberId: string) {
  const [member] = await executor.select().from(members).where(eq(members.id, memberId)).limit(1);
  if (!member) {
    throw new MemberError(404, "MEMBER_NOT_FOUND", "Anggota tidak ditemukan.");
  }
  return member;
}

async function attachPaymentMethod(
  executor: Parameters<typeof syncMemberCache>[0],
  memberId: string,
  paymentMethod: HtmPaymentMethod,
  walletId: string,
): Promise<Member> {
  const [updated] = await executor
    .update(members)
    .set({
      htmPaymentMethod: paymentMethod,
      htmWalletId: walletId,
      updatedAt: new Date(),
    })
    .where(eq(members.id, memberId))
    .returning();
  return updated;
}

function validateAmount(amount: number | undefined, remaining: number, mode?: HtmPaymentMode) {
  const resolved = mode === "PAID" && amount === undefined ? remaining : amount;

  if (resolved === undefined) {
    throw new MemberError(400, "INVALID_AMOUNT", "Nominal pembayaran HTM wajib diisi.");
  }
  if (!Number.isInteger(resolved) || resolved <= 0) {
    throw new MemberError(400, "INVALID_AMOUNT", "Nominal pembayaran harus bilangan bulat > 0.");
  }
  if (resolved > remaining) {
    throw new MemberError(
      400,
      "INVALID_AMOUNT",
      `Nominal pembayaran melebihi sisa kekurangan HTM sebesar ${remaining}.`,
      { remaining, requested: resolved },
    );
  }
  if (mode === "PAID" && resolved !== remaining) {
    throw new MemberError(
      400,
      "INVALID_AMOUNT",
      `Pelunasan sisa harus sama dengan sisa kekurangan HTM sebesar ${remaining}.`,
      { remaining, requested: resolved },
    );
  }
  if (mode === "PARTIAL" && resolved >= remaining) {
    throw new MemberError(
      400,
      "INVALID_AMOUNT",
      `Pembayaran parsial harus kurang dari sisa kekurangan HTM sebesar ${remaining}.`,
      { remaining, requested: resolved },
    );
  }

  return resolved;
}

export async function recordHtmPayment(
  db: Db,
  input: RecordHtmPaymentInput,
): Promise<MemberTransactionResult> {
  return db.transaction(async (tx) => {
    const settings = await getAppSettings(tx);
    const member = await findMember(tx, input.memberId);

    // Cek status sebelum sinkronisasi. Sinkronisasi bisa menurunkan status PAID
    // dari impor (yang tidak punya DEBET HTM) menjadi UNPAID, sehingga guard
    // di bawah tidak akan pernah aktif untuk anggota tersebut.
    if (member.htmStatus === "PAID") {
      throw new MemberError(409, "HTM_ALREADY_PAID", "HTM anggota ini sudah lunas.");
    }

    const synced = await syncMemberCache(tx, member.id, settings.htmAmount);
    const paidAmount = synced?.htmPaidAmount ?? 0;
    const remaining = settings.htmAmount - paidAmount;

    if (remaining <= 0) {
      throw new MemberError(409, "HTM_ALREADY_PAID", "HTM anggota ini sudah lunas.");
    }

    const amount = validateAmount(input.amount, remaining, input.mode);
    const wallet = await resolveWallet(tx, {
      walletId: input.walletId,
      walletHolder: input.walletHolder,
    });

    const transaction = await insertMemberDebet(tx, {
      member,
      paymentType: "HTM",
      amount,
      description: htmDescription(member),
      walletId: wallet.id,
      transactionDate: input.transactionDate,
      receiptImageUrls: input.receiptImageUrls ?? [],
      notes: input.notes ?? null,
      auditPayload: {
        action: "PAY_HTM",
        mode: input.mode ?? "CUSTOM",
        paymentMethod: input.paymentMethod,
        remainingBefore: remaining,
      },
    });

    await syncMemberCache(tx, member.id, settings.htmAmount);
    const updatedMember = await attachPaymentMethod(tx, member.id, input.paymentMethod, wallet.id);

    return { member: updatedMember, transaction };
  });
}

export async function confirmPendingHtm(
  db: Db,
  input: ConfirmPendingHtmInput,
): Promise<MemberTransactionResult> {
  return db.transaction(async (tx) => {
    const settings = await getAppSettings(tx);
    const member = await findMember(tx, input.memberId);

    if (member.htmStatus !== "PENDING_VERIFICATION") {
      throw new MemberError(
        409,
        "MEMBER_NOT_PENDING",
        "Aksi Konfirmasi Lunas hanya untuk anggota berstatus PENDING_VERIFICATION.",
      );
    }

    const wallet = await resolveWallet(tx, {
      walletId: input.walletId,
      walletHolder: input.walletHolder,
    });

    const transaction = await insertMemberDebet(tx, {
      member,
      paymentType: "HTM",
      amount: settings.htmAmount,
      description: htmDescription(member),
      walletId: wallet.id,
      transactionDate: input.transactionDate,
      receiptImageUrls: input.receiptImageUrls ?? [],
      notes: input.notes ?? null,
      auditPayload: {
        action: "CONFIRM_PENDING_HTM",
        paymentMethod: input.paymentMethod,
        previousStatus: member.htmStatus,
        receiptNote: member.htmReceiptNote,
      },
    });

    await syncMemberCache(tx, member.id, settings.htmAmount);
    const updatedMember = await attachPaymentMethod(tx, member.id, input.paymentMethod, wallet.id);

    return { member: updatedMember, transaction };
  });
}

export async function resetPendingHtm(db: Db, input: ResetPendingHtmInput): Promise<Member> {
  const reason = input.reason.trim();
  if (!reason) {
    throw new MemberError(400, "INVALID_REASON", "Alasan reset wajib diisi.");
  }

  return db.transaction(async (tx) => {
    const member = await findMember(tx, input.memberId);

    if (member.htmStatus !== "PENDING_VERIFICATION") {
      throw new MemberError(
        409,
        "MEMBER_NOT_PENDING",
        "Reset ke Belum Bayar hanya untuk anggota berstatus PENDING_VERIFICATION.",
      );
    }

    const activeHtmRows = await tx
      .select({ id: transactions.id })
      .from(transactions)
      .where(
        and(
          eq(transactions.memberId, member.id),
          eq(transactions.type, "DEBET"),
          eq(transactions.paymentType, "HTM"),
          eq(transactions.isDeleted, false),
        ),
      );

    if (activeHtmRows.length > 0) {
      throw new MemberError(
        409,
        "HAS_HTM_PAYMENT",
        "Anggota sudah memiliki transaksi HTM aktif. Selesaikan lewat pelunasan, bukan reset.",
      );
    }

    const [updated] = await tx
      .update(members)
      .set({
        htmStatus: "UNPAID",
        htmPaidAmount: 0,
        htmPaidAt: null,
        htmPaymentMethod: null,
        htmWalletId: null,
        htmReceiptNote: null,
        updatedAt: new Date(),
      })
      .where(eq(members.id, member.id))
      .returning();

    await tx.insert(auditLogs).values({
      actor: "BENDAHARA",
      source: "MANUAL",
      entityType: "MEMBER",
      entityId: member.id,
      action: "UPDATE",
      payload: {
        action: "RESET_HTM_PENDING",
        reason,
        previousStatus: member.htmStatus,
        previousReceiptNote: member.htmReceiptNote,
      },
    });

    return updated;
  });
}
