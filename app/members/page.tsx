import { asc } from "drizzle-orm";
import { connection } from "next/server";
import { PageHeader } from "@/components/page-header";
import { getDb } from "@/lib/db";
import { members, wallets } from "@/lib/db/schema";
import { getAppSettings } from "@/lib/db/settings";
import { MembersClient, type MemberView, type WalletView } from "./members-client";

export const instant = false;

export const metadata = {
  title: "Anggota",
};

export default async function MembersPage() {
  await connection();
  const db = getDb();
  const [settings, memberRows, walletRows] = await Promise.all([
    getAppSettings(db),
    db.select().from(members).orderBy(asc(members.name)),
    db.select().from(wallets).orderBy(asc(wallets.holderName)),
  ]);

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
