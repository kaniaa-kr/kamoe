import { asc } from "drizzle-orm";
import { connection } from "next/server";
import { AppHeader } from "@/components/app-header";
import { getDb } from "@/lib/db";
import { members, wallets } from "@/lib/db/schema";
import { getAppSettings } from "@/lib/db/settings";
import { MembersClient, type MemberView, type WalletView } from "./members-client";

export const instant = false;

export const metadata = {
  title: "Manajemen HTM & Iuran",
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
    <main className="flex flex-1 flex-col">
      <AppHeader active="members" />

      <div className="mx-auto w-full max-w-4xl flex-1 px-5 py-8 sm:py-12">
        <div className="mb-8">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-emerald-700">
            Fase 2 · Manajemen HTM &amp; Iuran
          </p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight text-zinc-950 sm:text-3xl">
            Anggota PARTISI 2026
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-zinc-500">
            Kelola pelunasan HTM dan iuran rapat panitia. Seluruh cache status dihitung ulang
            otomatis dari transaksi aktif, sehingga angka di halaman ini selalu mengikuti pembukuan.
          </p>
        </div>

        <MembersClient
          initialMembers={memberViews}
          wallets={walletViews}
          htmAmount={settings.htmAmount}
          iuranAmount={settings.iuranAmount}
        />
      </div>
    </main>
  );
}
