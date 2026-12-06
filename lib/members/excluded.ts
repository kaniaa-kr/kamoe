import { and, eq } from "drizzle-orm";
import type { Db } from "../db";
import { auditLogs, members, transactions, type Member } from "../db/schema";
import { MemberError } from "./errors";

export type HtmExclusionCandidate = {
  htmStatus: string;
  hasActiveHtmDebet: boolean;
};

export type HtmUnpaidCandidate = {
  htmStatus: string;
  excludedFromHtm: boolean;
};

export type SetHtmExclusionInput = {
  memberId: string;
  excluded: boolean;
};

/**
 * Tombol penanda hanya boleh muncul untuk anggota UNPAID yang belum punya
 * transaksi DEBET HTM aktif. Status PAID dan PENDING tidak bisa diubah lewat
 * fitur ini.
 */
export function canToggleHtmExclusion(member: HtmExclusionCandidate): boolean {
  return member.htmStatus === "UNPAID" && !member.hasActiveHtmDebet;
}

/**
 * Hitungan "belum bayar" mengikuti aturan yang sama dengan filter Belum bayar.
 * Anggota yang tidak wajib HTM tidak dihitung meskipun htm_status tetap UNPAID.
 */
export function isHtmUnpaid(member: HtmUnpaidCandidate): boolean {
  return member.htmStatus === "UNPAID" && !member.excludedFromHtm;
}

/**
 * Menandai atau membatalkan penanda tidak wajib HTM dalam satu transaksi
 * database, sekaligus menulis audit SET_EXCLUDED_HTM atau UNSET_EXCLUDED_HTM.
 */
export async function setHtmExclusion(db: Db, input: SetHtmExclusionInput): Promise<Member> {
  return db.transaction(async (tx) => {
    const [member] = await tx.select().from(members).where(eq(members.id, input.memberId)).limit(1);

    if (!member) {
      throw new MemberError(404, "MEMBER_NOT_FOUND", "Anggota tidak ditemukan.");
    }

    if (member.htmStatus !== "UNPAID") {
      throw new MemberError(
        409,
        "MEMBER_NOT_UNPAID",
        "Penanda tidak wajib HTM hanya untuk anggota berstatus UNPAID.",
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
        "Anggota sudah memiliki transaksi DEBET HTM aktif. Penanda tidak wajib HTM tidak dapat diubah.",
      );
    }

    const [updated] = await tx
      .update(members)
      .set({ excludedFromHtm: input.excluded, updatedAt: new Date() })
      .where(eq(members.id, member.id))
      .returning();

    await tx.insert(auditLogs).values({
      actor: "BENDAHARA",
      source: "MANUAL",
      entityType: "MEMBER",
      entityId: member.id,
      action: input.excluded ? "SET_EXCLUDED_HTM" : "UNSET_EXCLUDED_HTM",
      payload: {
        memberName: member.name,
        role: member.role,
        previousExcludedFromHtm: member.excludedFromHtm,
        excludedFromHtm: input.excluded,
      },
    });

    return updated;
  });
}
