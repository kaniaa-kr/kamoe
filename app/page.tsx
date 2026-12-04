import { connection } from "next/server";
import { AppHeader } from "@/components/app-header";
import { getDashboardData, type CashHealthStatus } from "@/lib/dashboard/queries";
import { getDb } from "@/lib/db";
import { formatRupiah } from "@/lib/format";

export const instant = false;

export const metadata = {
  title: "Dashboard Kesehatan Kas",
};

const HEALTH_META: Record<
  CashHealthStatus,
  { label: string; className: string; dot: string; description: string }
> = {
  HIJAU: {
    label: "Hijau · Aman",
    className: "bg-emerald-50 text-emerald-700 ring-emerald-200",
    dot: "bg-emerald-500",
    description: "Kas riil mencukupi sisa pagu ditambah buffer Rp500.000.",
  },
  KUNING: {
    label: "Kuning · Waspada",
    className: "bg-amber-50 text-amber-700 ring-amber-200",
    dot: "bg-amber-500",
    description: "Kas riil masih menutup sisa pagu, tetapi belum mencapai buffer Rp500.000.",
  },
  MERAH: {
    label: "Merah · Kritis",
    className: "bg-red-50 text-red-700 ring-red-200",
    dot: "bg-red-500",
    description: "Kas riil berada di bawah sisa pagu rencana belanja.",
  },
};

function MetricCard({
  label,
  value,
  hint,
  tone = "default",
}: {
  label: string;
  value: string;
  hint: string;
  tone?: "default" | "simulation";
}) {
  return (
    <div
      className={`rounded-2xl border p-5 ${
        tone === "simulation"
          ? "border-dashed border-indigo-200 bg-indigo-50/60"
          : "border-zinc-200 bg-white"
      }`}
    >
      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-zinc-500">{label}</p>
      <p className="mt-2 text-2xl font-semibold tracking-tight text-zinc-950 tabular-nums sm:text-3xl">
        {value}
      </p>
      <p className="mt-2 text-xs leading-5 text-zinc-500">{hint}</p>
    </div>
  );
}

export default async function DashboardPage() {
  await connection();
  const data = await getDashboardData(getDb());
  const health = HEALTH_META[data.status];

  return (
    <main className="flex flex-1 flex-col">
      <AppHeader active="dashboard" />

      <div className="mx-auto w-full max-w-6xl flex-1 px-5 py-8 sm:py-10">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-emerald-700">
              Fase {data.activePhaseCode} · Dashboard Kesehatan Kas
            </p>
            <h1 className="mt-2 text-2xl font-semibold tracking-tight text-zinc-950 sm:text-3xl">
              Posisi kas &amp; Dana Aman
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-zinc-500">
              Dana Aman adalah pagu rencana belanja, bukan uang yang dikunci. Kas riil dihitung
              menyatu dari seluruh dompet pemegang kas.
            </p>
          </div>
          <span
            className={`inline-flex items-center gap-2 self-start rounded-full px-3 py-1.5 text-xs font-semibold ring-1 ${health.className}`}
          >
            <span className={`h-2 w-2 rounded-full ${health.dot}`} aria-hidden />
            {health.label}
          </span>
        </div>

        <section className="mt-7 grid gap-4 md:grid-cols-3">
          <MetricCard
            label="Kas Riil Saat Ini"
            value={formatRupiah(data.kasRiil)}
            hint="Saldo awal dompet + DEBET - KREDIT + ADJUSTMENT dari transaksi aktif."
          />
          <MetricCard
            label="Sisa Pagu Belum Terealisasi"
            value={formatRupiah(data.sisaPagu)}
            hint="Penjumlahan per item dengan floor 0, bukan total pagu dikurangi total realisasi global."
          />
          <MetricCard
            label="Simulasi Skenario Belanja 100%"
            value={formatRupiah(data.simulationBalance)}
            hint="Kas riil dikurangi sisa pagu. Ini simulasi worst-case, bukan saldo kas."
            tone="simulation"
          />
        </section>

        <p className="mt-3 text-xs leading-5 text-zinc-500">{health.description}</p>

        <section className="mt-8 grid gap-4 lg:grid-cols-[1fr_1.4fr]">
          <div className="rounded-2xl border border-zinc-200 bg-white p-5">
            <h2 className="text-sm font-semibold text-zinc-950">Saldo per Pemegang Kas</h2>
            <p className="mt-1 text-xs text-zinc-500">
              Kas menyatu, tetapi saldo sistem tetap dirinci per dompet untuk rekonsiliasi.
            </p>
            <div className="mt-4 space-y-3">
              {data.wallets.map((wallet) => (
                <div
                  key={wallet.id}
                  className="flex items-center justify-between rounded-xl bg-zinc-50 px-4 py-3"
                >
                  <div>
                    <p className="text-sm font-medium text-zinc-900">{wallet.holderName}</p>
                    <p className="text-xs text-zinc-500">
                      {wallet.channel} · saldo awal {formatRupiah(wallet.initialBalance)}
                    </p>
                  </div>
                  <p className="text-base font-semibold text-zinc-950 tabular-nums">
                    {formatRupiah(wallet.balance)}
                  </p>
                </div>
              ))}
            </div>
            <div className="mt-4 flex items-center justify-between border-t border-zinc-100 pt-3 text-xs text-zinc-500">
              <span>Total kas riil</span>
              <span className="font-semibold text-zinc-900 tabular-nums">
                {formatRupiah(data.kasRiil)}
              </span>
            </div>
          </div>

          <div className="rounded-2xl border border-zinc-200 bg-white p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-zinc-950">Ringkasan Dana Aman</h2>
                <p className="mt-1 text-xs text-zinc-500">
                  Pagu fase {data.activePhaseCode} dan realisasi item KREDIT aktif.
                </p>
              </div>
              {data.overbudgetCount > 0 ? (
                <span className="rounded-full bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-700 ring-1 ring-red-200">
                  {data.overbudgetCount} item overbudget
                </span>
              ) : (
                <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200">
                  Tidak ada overbudget
                </span>
              )}
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              <div className="rounded-xl bg-zinc-50 px-4 py-3">
                <p className="text-xs text-zinc-500">Total pagu</p>
                <p className="mt-1 text-sm font-semibold text-zinc-950 tabular-nums">
                  {formatRupiah(data.totalPagu)}
                </p>
              </div>
              <div className="rounded-xl bg-zinc-50 px-4 py-3">
                <p className="text-xs text-zinc-500">Total realisasi</p>
                <p className="mt-1 text-sm font-semibold text-zinc-950 tabular-nums">
                  {formatRupiah(data.totalRealisasi)}
                </p>
              </div>
              <div className="rounded-xl bg-zinc-50 px-4 py-3">
                <p className="text-xs text-zinc-500">Sisa pagu</p>
                <p className="mt-1 text-sm font-semibold text-zinc-950 tabular-nums">
                  {formatRupiah(data.sisaPagu)}
                </p>
              </div>
            </div>
            <p className="mt-4 rounded-xl bg-amber-50 px-4 py-3 text-xs leading-5 text-amber-800 ring-1 ring-amber-100">
              Status {health.label.toLowerCase()} dihitung dari kas riil versus sisa pagu. Buffer
              waspada: {formatRupiah(data.statusThreshold)}.
            </p>
          </div>
        </section>

        <section className="mt-8">
          <div className="flex flex-col gap-1">
            <h2 className="text-base font-semibold tracking-tight text-zinc-950">
              Monitoring Dana Aman per Bidang
            </h2>
            <p className="text-xs leading-5 text-zinc-500">
              Buka bidang untuk melihat rincian item, realisasi, sisa anggaran, dan badge
              overbudget.
            </p>
          </div>

          <div className="mt-4 space-y-2">
            {data.divisions.map((division) => (
              <details
                key={division.division}
                className="group rounded-xl border border-zinc-200 bg-white open:shadow-sm"
              >
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-zinc-950">{division.division}</p>
                    <p className="text-xs text-zinc-500">
                      {division.items.length} item · sisa {formatRupiah(division.sisaPagu)}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-xs text-zinc-500">Realisasi</p>
                    <p className="text-sm font-semibold text-zinc-900 tabular-nums">
                      {formatRupiah(division.totalRealisasi)}
                    </p>
                  </div>
                </summary>

                <div className="border-t border-zinc-100 px-4 py-3">
                  {division.items.length === 0 ? (
                    <p className="text-xs text-zinc-500">
                      Belum ada item Dana Aman pada bidang ini.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      <div className="hidden grid-cols-[1.6fr_repeat(3,1fr)] gap-2 px-2 text-[11px] font-semibold uppercase tracking-wide text-zinc-400 sm:grid">
                        <span>Item</span>
                        <span className="text-right">Pagu</span>
                        <span className="text-right">Realisasi</span>
                        <span className="text-right">Sisa</span>
                      </div>
                      {division.items.map((item) => (
                        <div
                          key={item.id}
                          className="grid gap-1 rounded-lg bg-zinc-50 px-3 py-2 text-xs sm:grid-cols-[1.6fr_repeat(3,1fr)] sm:items-center sm:gap-2"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-medium text-zinc-900">{item.itemName}</p>
                            <p className="text-[11px] text-zinc-500">
                              {item.qty} {item.unit} × {formatRupiah(item.unitPrice)}
                            </p>
                          </div>
                          <p className="text-right text-zinc-600 tabular-nums">
                            <span className="sm:hidden">Pagu: </span>
                            {formatRupiah(item.totalBudget)}
                          </p>
                          <p className="text-right text-zinc-600 tabular-nums">
                            <span className="sm:hidden">Realisasi: </span>
                            {formatRupiah(item.realization)}
                          </p>
                          <div className="flex items-center justify-end gap-2">
                            <p className="text-right font-medium text-zinc-900 tabular-nums">
                              <span className="sm:hidden">Sisa: </span>
                              {formatRupiah(item.remaining)}
                            </p>
                            {item.overbudget ? (
                              <span className="rounded-full bg-red-50 px-2 py-0.5 text-[10px] font-semibold text-red-700 ring-1 ring-red-200">
                                Overbudget
                              </span>
                            ) : null}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </details>
            ))}
          </div>
        </section>
      </div>
    </main>
  );
}
