import { connection } from "next/server";
import { AppHeader } from "@/components/app-header";
import { getDashboardData } from "@/lib/dashboard/queries";
import { getDb } from "@/lib/db";
import { OpnameClient } from "./opname-client";

export const instant = false;

export const metadata = {
  title: "Opname Kas per Dompet",
};

export default async function OpnamePage() {
  await connection();
  const data = await getDashboardData(getDb());

  return (
    <main className="flex flex-1 flex-col">
      <AppHeader active="opname" />

      <div className="mx-auto w-full max-w-4xl flex-1 px-5 py-8 sm:py-10">
        <div className="mb-7">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-emerald-700">
            Fase {data.activePhaseCode} · Rekonsiliasi
          </p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight text-zinc-950 sm:text-3xl">
            Opname kas per dompet
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-zinc-500">
            Masukkan saldo fisik dan saldo rekening aktual untuk Muni dan Riri. Setiap selisih
            dibuat sebagai satu transaksi ADJUSTMENT terpisah dengan jejak audit opname.
          </p>
        </div>

        <OpnameClient
          wallets={data.wallets.map((wallet) => ({
            id: wallet.id,
            holderName: wallet.holderName,
            channel: wallet.channel,
            balance: wallet.balance,
          }))}
        />
      </div>
    </main>
  );
}
