import Link from "next/link";
import { connection } from "next/server";
import {
  ArrowDownLeft,
  ArrowUpRight,
  ChevronDown,
  ClipboardCheck,
  HandCoins,
  Plus,
  SlidersHorizontal,
  Wallet,
} from "lucide-react";
import { CashFlowChart, StatisticDonut } from "@/components/dashboard/charts-lazy";
import { EmptyState } from "@/components/empty-state";
import { HelpDrawer } from "@/components/help-drawer";
import { MoneyText } from "@/components/money-text";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { buttonStyles } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { WalletTransferList, WalletTransferModal } from "@/components/wallet-transfer-modal";
import { getDashboardCharts } from "@/lib/dashboard/charts";
import {
  getDashboardData,
  getRecentTransactions,
  type CashHealthStatus,
} from "@/lib/dashboard/queries";
import { getDb } from "@/lib/db";
import { formatRupiah } from "@/lib/format";
import { cn } from "@/lib/utils";
import { listWalletTransfers } from "@/lib/wallets/transfers";

export const instant = false;

export const metadata = {
  title: "Beranda",
};

type HealthData = { statusThreshold: number; sisaPagu: number; kasRiil: number };

const HEALTH: Record<
  CashHealthStatus,
  { label: string; tone: "success" | "warning" | "danger"; sentence: (data: HealthData) => string }
> = {
  HIJAU: {
    label: "Aman",
    tone: "success",
    sentence: (data) =>
      `Uang kas cukup untuk semua sisa anggaran, plus cadangan ${formatRupiah(data.statusThreshold)}.`,
  },
  KUNING: {
    label: "Waspada",
    tone: "warning",
    sentence: (data) =>
      `Uang kas masih menutup semua sisa anggaran, tetapi cadangan ${formatRupiah(data.statusThreshold)} belum penuh.`,
  },
  MERAH: {
    label: "Kritis",
    tone: "danger",
    sentence: (data) =>
      `Uang kas belum menutup semua sisa anggaran. Kurang ${formatRupiah(
        Math.max(0, data.sisaPagu - data.kasRiil),
      )}.`,
  },
};

const dateFormatter = new Intl.DateTimeFormat("id-ID", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

function formatDate(isoDate: string): string {
  const parsed = new Date(`${isoDate}T00:00:00Z`);
  return Number.isNaN(parsed.getTime()) ? isoDate : dateFormatter.format(parsed);
}

function channelLabel(channel: string): string {
  return channel.toLowerCase() === "cash" ? "Tunai" : channel;
}

function MetricCard({
  label,
  value,
  hint,
  tone = "default",
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: "default" | "estimate";
}) {
  return (
    <div
      className={cn(
        "min-w-0 rounded-card border bg-surface p-3.5 sm:p-4",
        tone === "estimate" ? "border-dashed border-line" : "border-line",
      )}
    >
      <p className="text-sm leading-5 text-muted">{label}</p>
      <p className="mt-1.5 truncate font-mono text-base font-semibold tabular-nums text-ink sm:text-xl">
        {value}
      </p>
      {hint ? <p className="mt-1 text-xs leading-5 text-muted">{hint}</p> : null}
    </div>
  );
}

export default async function BerandaPage() {
  await connection();
  const db = getDb();
  const [data, charts, recentTransactions, walletTransfers] = await Promise.all([
    getDashboardData(db),
    getDashboardCharts(db),
    getRecentTransactions(db, 5),
    listWalletTransfers(db),
  ]);

  const health = HEALTH[data.status];
  const divisions = data.divisions.filter((division) => division.items.length > 0);
  const isEmpty =
    recentTransactions.length === 0 && data.kasRiil === 0 && data.totalRealisasi === 0;

  return (
    <div>
      <PageHeader
        title="Beranda"
        description="Ringkasan uang kas PARTISI 2026."
        help={
          <HelpDrawer
            title="Cara pakai Beranda"
            steps={[
              "Lihat angka Uang kas sekarang di kartu hijau. Itu total uang di semua kantong.",
              "Di bawahnya ada rincian tiap kantong: Muni (Tunai), Muni (DANA), dan Riri.",
              "Untuk memindahkan uang antar-kantong, misalnya Muni setor tunai ke DANA, tekan Pindah saldo. Total uang kas tidak berubah.",
              "Kartu Sisa anggaran menunjukkan anggaran yang belum terpakai. Kartu di bawahnya hanya perkiraan, bukan saldo.",
            ]}
          />
        }
      />

      <div className="flex flex-col gap-4 lg:grid lg:grid-cols-2 lg:items-start">
        {/* Kolom kiri (desktop): hero, aksi cepat, angka, statistik */}
        <div className="contents lg:flex lg:flex-col lg:gap-4">
          <section className="relative order-1 min-w-0 overflow-hidden rounded-card bg-primary p-5 text-white sm:p-6">
            <p className="text-sm text-white/75">Uang kas sekarang</p>
            <p className="mt-1 font-mono text-3xl font-semibold tracking-tight tabular-nums sm:text-4xl">
              {formatRupiah(data.kasRiil)}
            </p>

            {isEmpty ? (
              <>
                <div className="mt-3">
                  <StatusBadge tone="neutral">Belum ada data</StatusBadge>
                </div>
                <p className="mt-3 text-sm leading-6 text-white/80">
                  Impor data PARTISI atau catat transaksi pertama. Status kas akan muncul setelah
                  ada data.
                </p>
                <div className="mt-4 flex flex-wrap gap-2">
                  <Link
                    href="/import"
                    className="inline-flex h-11 items-center rounded-control bg-white px-4 text-sm font-semibold text-primary"
                  >
                    Impor data
                  </Link>
                  <Link
                    href="/transactions?tambah=1"
                    className="inline-flex h-11 items-center rounded-control border border-white/30 px-4 text-sm font-semibold text-white"
                  >
                    Tambah transaksi
                  </Link>
                </div>
              </>
            ) : (
              <>
                <div className="mt-3">
                  <StatusBadge tone={health.tone} dot>
                    {health.label}
                  </StatusBadge>
                </div>
                <p className="mt-3 text-sm leading-6 text-white/80">{health.sentence(data)}</p>
              </>
            )}

            <div className="mt-5 grid grid-cols-1 gap-3 border-t border-white/15 pt-4">
              {data.wallets.map((wallet) => (
                <div key={wallet.id} className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{wallet.holderName}</p>
                    <p className="text-xs text-white/65">{channelLabel(wallet.channel)}</p>
                  </div>
                  <p className="shrink-0 font-mono text-base font-semibold tabular-nums">
                    {formatRupiah(wallet.balance)}
                  </p>
                </div>
              ))}
            </div>

            <div
              aria-hidden
              className="pointer-events-none absolute -right-12 -top-12 size-44 rounded-full bg-accent-glow/20 blur-2xl"
            />
          </section>

          <section aria-label="Aksi cepat" className="order-2 min-w-0">
            <div className="grid grid-cols-2 gap-2">
              <Link
                href="/transactions?tambah=1"
                className={buttonStyles({ variant: "primary", className: "w-full" })}
              >
                <Plus className="size-4" aria-hidden />
                Tambah transaksi
              </Link>
              <WalletTransferModal
                wallets={data.wallets}
                nextPath="/"
                className="w-full justify-center"
              />
              <Link
                href="/members"
                className={buttonStyles({ variant: "secondary", className: "w-full" })}
              >
                <HandCoins className="size-4" aria-hidden />
                Catat bayar HTM
              </Link>
              <Link
                href="/opname"
                className={buttonStyles({ variant: "secondary", className: "w-full" })}
              >
                <ClipboardCheck className="size-4" aria-hidden />
                Cek kas
              </Link>
            </div>
          </section>

          <section aria-label="Ringkasan angka" className="order-3 grid min-w-0 grid-cols-2 gap-3">
            <MetricCard label="Total pemasukan" value={formatRupiah(charts.totalIncome)} />
            <MetricCard label="Total pengeluaran" value={formatRupiah(charts.totalExpense)} />
            <MetricCard
              label="Sisa anggaran"
              value={formatRupiah(data.sisaPagu)}
              hint="Anggaran yang belum terpakai."
            />
            <MetricCard
              label="Kas jika sisa anggaran habis"
              value={formatRupiah(data.simulationBalance)}
              hint="Perkiraan, bukan saldo."
              tone="estimate"
            />
          </section>

          <div className="order-5 min-w-0">
            <StatisticDonut expense={charts.expenseByDivision} income={charts.incomeBySource} />
          </div>
        </div>

        {/* Kolom kanan (desktop): arus kas, anggaran, transaksi terbaru */}
        <div className="contents lg:flex lg:flex-col lg:gap-4">
          <div className="order-4 min-w-0">
            <CashFlowChart
              daily={charts.dailyFlow}
              dailyTruncated={charts.dailyRangeTruncated}
              event={charts.eventFlow}
              totalIncome={charts.totalIncome}
              totalExpense={charts.totalExpense}
              adjustmentTotal={charts.adjustmentTotal}
              adjustmentCount={charts.adjustmentCount}
            />
          </div>

          <section aria-labelledby="budget-title" className="order-6 min-w-0">
            <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
              <h2 id="budget-title" className="text-lg font-semibold tracking-tight text-ink">
                Anggaran per bidang
              </h2>
              {data.overbudgetCount > 0 ? (
                <StatusBadge tone="danger">{data.overbudgetCount} item melebihi</StatusBadge>
              ) : (
                <StatusBadge tone="success">Sesuai anggaran</StatusBadge>
              )}
            </div>

            {divisions.length === 0 ? (
              <EmptyState
                icon={<Wallet className="size-5" aria-hidden />}
                title="Belum ada anggaran"
                description="Anggaran per bidang muncul setelah data anggaran diimpor."
              />
            ) : (
              <div className="space-y-2">
                {divisions.map((division) => {
                  const percentage =
                    division.totalPagu > 0
                      ? (division.totalRealisasi / division.totalPagu) * 100
                      : 0;
                  const overbudget = division.totalRealisasi > division.totalPagu;
                  return (
                    <details
                      key={division.division}
                      className="group rounded-card border border-line bg-surface"
                    >
                      <summary className="cursor-pointer list-none px-4 py-3.5">
                        <div className="flex items-start justify-between gap-3">
                          <p className="font-semibold text-ink">{division.division}</p>
                          <ChevronDown
                            className="size-5 shrink-0 text-muted transition-transform group-open:rotate-180"
                            aria-hidden
                          />
                        </div>
                        {division.totalRealisasi > 0 ? (
                          <>
                            <p className="mt-0.5 text-sm text-muted">
                              Terpakai{" "}
                              <span className="font-mono tabular-nums">
                                {formatRupiah(division.totalRealisasi)}
                              </span>{" "}
                              dari{" "}
                              <span className="font-mono tabular-nums">
                                {formatRupiah(division.totalPagu)}
                              </span>
                            </p>
                            <div className="mt-2">
                              <Progress
                                value={percentage}
                                tone={overbudget ? "danger" : "accent"}
                                label={`Pemakaian anggaran ${division.division}`}
                              />
                            </div>
                          </>
                        ) : (
                          <p className="mt-0.5 text-sm text-muted">
                            Belum ada pengeluaran yang dikaitkan ke anggaran.
                          </p>
                        )}
                        {overbudget ? (
                          <div className="mt-2">
                            <StatusBadge tone="danger">Melebihi anggaran</StatusBadge>
                          </div>
                        ) : null}
                      </summary>

                      <ul className="space-y-2 border-t border-line px-4 py-3">
                        {division.items.map((item) => (
                          <li key={item.id} className="rounded-control bg-canvas px-3 py-2.5">
                            <p className="truncate font-medium text-ink">{item.itemName}</p>
                            <p className="mt-0.5 text-sm text-muted">
                              Anggaran{" "}
                              <span className="font-mono tabular-nums">
                                {formatRupiah(item.totalBudget)}
                              </span>{" "}
                              · Terpakai{" "}
                              <span className="font-mono tabular-nums">
                                {formatRupiah(item.realization)}
                              </span>
                            </p>
                            <p className="text-sm text-muted">
                              Sisa{" "}
                              <span className="font-mono font-medium tabular-nums text-ink">
                                {formatRupiah(item.remaining)}
                              </span>
                            </p>
                          </li>
                        ))}
                      </ul>
                    </details>
                  );
                })}
              </div>
            )}
          </section>

          <section aria-labelledby="recent-title" className="order-7 min-w-0">
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 id="recent-title" className="text-lg font-semibold tracking-tight text-ink">
                Transaksi terbaru
              </h2>
              <Link
                href="/transactions"
                className="inline-flex h-11 items-center rounded-control px-2 text-sm font-semibold text-primary hover:bg-primary-soft"
              >
                Lihat semua
              </Link>
            </div>

            {recentTransactions.length === 0 ? (
              <EmptyState
                icon={<SlidersHorizontal className="size-5" aria-hidden />}
                title="Belum ada transaksi"
                description="Impor data atau catat transaksi pertama untuk mulai mencatat uang kas."
                action={
                  <Link href="/transactions?tambah=1" className={buttonStyles()}>
                    <Plus className="size-4" aria-hidden />
                    Tambah transaksi
                  </Link>
                }
              />
            ) : (
              <div className="overflow-hidden rounded-card border border-line bg-surface">
                <ul className="divide-y divide-line">
                  {recentTransactions.map((transaction) => {
                    const isIncome = transaction.type === "DEBET";
                    const isExpense = transaction.type === "KREDIT";
                    const Icon = isIncome
                      ? ArrowDownLeft
                      : isExpense
                        ? ArrowUpRight
                        : SlidersHorizontal;
                    const typeLabel = isIncome
                      ? "Pemasukan"
                      : isExpense
                        ? "Pengeluaran"
                        : "Penyesuaian";
                    return (
                      <li key={transaction.id} className="flex items-center gap-3 px-4 py-3">
                        <span
                          className={cn(
                            "grid size-10 shrink-0 place-items-center rounded-full",
                            isIncome && "bg-success-soft text-success",
                            isExpense && "bg-danger-soft text-danger",
                            !isIncome && !isExpense && "bg-canvas text-muted",
                          )}
                        >
                          <Icon className="size-5" aria-hidden />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-medium text-ink">{transaction.description}</p>
                          <p className="truncate text-sm text-muted">
                            {formatDate(transaction.transactionDate)} · {typeLabel} ·{" "}
                            {transaction.division}
                          </p>
                        </div>
                        <div className="shrink-0 text-right">
                          <MoneyText
                            value={isExpense ? -transaction.totalAmount : transaction.totalAmount}
                            tone={isIncome ? "positive" : isExpense ? "negative" : "muted"}
                            signed={transaction.type !== "ADJUSTMENT"}
                            className="text-sm font-semibold"
                          />
                          {transaction.receiptCode ? (
                            <p className="font-mono text-xs text-muted">
                              {transaction.receiptCode}
                            </p>
                          ) : (
                            <p className="text-xs text-muted">Belum ada nomor nota</p>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}

            <div className="mt-4">
              <WalletTransferList transfers={walletTransfers} nextPath="/" />
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
