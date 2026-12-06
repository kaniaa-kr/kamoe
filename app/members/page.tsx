import { and, asc, eq } from "drizzle-orm";
import { connection } from "next/server";
import { PageHeader } from "@/components/page-header";
import { getDb } from "@/lib/db";
import { members, transactions, wallets } from "@/lib/db/schema";
import { getAppSettings } from "@/lib/db/settings";
import { MembersClient, type MemberView, type WalletView } from "./members-client";
import { HelpDrawer } from "@/components/help-drawer";

export const instant = false;

export const metadata = {
  title: "Anggota",
};

export default async function MembersPage() {
  await connection();
  const db = getDb();
  const [settings, memberRows, walletRows, activeHtmRows] = await Promise.all([
    getAppSettings(db),
    db.select().from(members).orderBy(asc(members.name)),
    db.select().from(wallets).orderBy(asc(wallets.holderName)),
    db
      .select({ memberId: transactions.memberId })
      .from(transactions)
      .where(
        and(
          eq(transactions.type, "DEBET"),
          eq(transactions.paymentType, "HTM"),
          eq(transactions.isDeleted, false),
        ),
      ),
  ]);

  const activeHtmMemberIds = new Set(
    activeHtmRows
      .map((row) => row.memberId)
      .filter((memberId): memberId is string => memberId !== null),
  );

  const memberViews: MemberView[] = memberRows.map((member) => ({
    id: member.id,
    name: member.name,
    role: member.role,
    division: member.division,
    htmStatus: member.htmStatus as MemberView["htmStatus"],
    htmPaidAmount: member.htmPaidAmount,
    htmPaidAt: member.htmPaidAt,
    htmPaymentMethod: member.htmPaymentMethod,
    htmReceiptNote: member.htmReceiptNote,
    excludedFromHtm: member.excludedFromHtm,
    hasActiveHtmDebet: activeHtmMemberIds.has(member.id),
    rabes1Paid: member.rabes1Paid,
    rabes2Paid: member.rabes2Paid,
    ratekPaid: member.ratekPaid,
  }));

  const walletViews: WalletView[] = walletRows.map((wallet) => ({
    id: wallet.id,
    holderName: wallet.holderName,
    channel: wallet.channel,
  }));

  return (
    <div>
      <PageHeader
        title="Anggota"
        description="Kelola pembayaran HTM dan iuran rapat panitia PARTISI 2026."
        help={
          <HelpDrawer
            title="Cara pakai Anggota"
            steps={[
              "Pilih tab Panitia atau Peserta, lalu cari nama atau bidang.",
              "Untuk pelunasan HTM, tekan Catat pembayaran HTM, isi nominal, pilih pemegang kas, lalu simpan. Nominal yang kurang tercatat sebagai Kurang bayar.",
              "Ketuk Rabes 1, Rabes 2, atau Ratek untuk menandai iuran lunas. Ketuk lagi untuk membatalkan.",
              "Tekan Salin tagihan untuk membuat teks pengingat WhatsApp yang berisi daftar yang belum lunas.",
            ]}
          />
        }
      />

      <MembersClient
        initialMembers={memberViews}
        wallets={walletViews}
        htmAmount={settings.htmAmount}
        iuranAmount={settings.iuranAmount}
      />
    </div>
  );
}
