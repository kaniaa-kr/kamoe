import { and, eq } from "drizzle-orm";
import type { Db } from "../db";
import { getAppSettings } from "../db/settings";
import { auditLogs, members, transactions, type Member, type Transaction } from "../db/schema";
import type { WalletHolder } from "../constants";
import { MemberError } from "./errors";
import { insertMemberDebet, iuranDescription, type MemberPaymentType } from "./debet";
import { syncMemberCache } from "./sync-cache";
import { resolveWallet } from "./wallets";
import { IURAN_PAYMENT_TYPES, type HtmPaymentMethod, type IuranPaymentType } from "./constants";

export { IURAN_PAYMENT_TYPES };
export type { IuranPaymentType };

export type ToggleIuranInput = {
  memberId: string;
  paymentType: IuranPaymentType;
  enabled: boolean;
  walletId?: string;
  walletHolder?: WalletHolder;
  paymentMethod?: HtmPaymentMethod;
  transactionDate: string;
};

export type ToggleIuranResult = {
  member: Member;
  transaction: Transaction | null;
  affectedTransactions: Transaction[];
};

export async function toggleIuran(db: Db, input: ToggleIuranInput): Promise<ToggleIuranResult> {
  return db.transaction(async (tx) => {
    const settings = await getAppSettings(tx);
    const [member] = await tx.select().from(members).where(eq(members.id, input.memberId)).limit(1);

    if (!member) {
      throw new MemberError(404, "MEMBER_NOT_FOUND", "Anggota tidak ditemukan.");
    }
    if (member.role !== "panitia") {
      throw new MemberError(
        422,
        "IURAN_ONLY_PANITIA",
        "Iuran rapat hanya berlaku untuk anggota panitia.",
      );
    }

    const activeRows = await tx
      .select()
      .from(transactions)
      .where(
        and(
          eq(transactions.memberId, member.id),
          eq(transactions.type, "DEBET"),
          eq(transactions.paymentType, input.paymentType),
          eq(transactions.isDeleted, false),
        ),
      );

    if (input.enabled) {
      if (activeRows.length > 0) {
        throw new MemberError(
          409,
          "IURAN_ALREADY_PAID",
          `Iuran ${input.paymentType} anggota ini sudah aktif.`,
        );
      }

      const wallet = await resolveWallet(tx, {
        walletId: input.walletId,
        walletHolder: input.walletHolder,
      });

      const transaction = await insertMemberDebet(tx, {
        member,
        paymentType: input.paymentType as MemberPaymentType,
        amount: settings.iuranAmount,
        description: iuranDescription(member, input.paymentType),
        walletId: wallet.id,
        transactionDate: input.transactionDate,
        auditPayload: {
          action: "TOGGLE_IURAN_ON",
          paymentMethod: input.paymentMethod ?? "Cash",
        },
      });

      const updatedMember = await syncMemberCache(tx, member.id, settings.htmAmount);
      return {
        member: updatedMember ?? member,
        transaction,
        affectedTransactions: [transaction],
      };
    }

    if (activeRows.length === 0) {
      throw new MemberError(
        409,
        "IURAN_NOT_PAID",
        `Iuran ${input.paymentType} anggota ini belum aktif.`,
      );
    }

    const now = new Date();
    for (const row of activeRows) {
      await tx
        .update(transactions)
        .set({ isDeleted: true, updatedAt: now })
        .where(eq(transactions.id, row.id));

      await tx.insert(auditLogs).values({
        actor: "BENDAHARA",
        source: "MANUAL",
        entityType: "TRANSACTION",
        entityId: row.id,
        action: "DELETE",
        payload: {
          action: "TOGGLE_IURAN_OFF",
          memberId: member.id,
          memberName: member.name,
          paymentType: input.paymentType,
          amount: row.totalAmount,
          softDeleted: true,
        },
      });
    }

    const updatedMember = await syncMemberCache(tx, member.id, settings.htmAmount);
    return {
      member: updatedMember ?? member,
      transaction: null,
      affectedTransactions: activeRows,
    };
  });
}
