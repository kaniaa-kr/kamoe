import Link from "next/link";
import { connection } from "next/server";
import {
  ArrowDownLeft,
  ArrowUpRight,
  ChevronDown,
  Plus,
  SlidersHorizontal,
  Wallet,
} from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { MoneyText } from "@/components/money-text";
import { PageHeader } from "@/components/page-header";
import { StatCard } from "@/components/stat-card";
import { StatusBadge } from "@/components/status-badge";
import { buttonStyles } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { WalletTransferList, WalletTransferModal } from "@/components/wallet-transfer-modal";
import {
  getDashboardData,
  getRecentTransactions,
  type CashHealthStatus,
} from "@/lib/dashboard/queries";
import { getDb } from "@/lib/db";
import { formatRupiah } from "@/lib/format";
import { listWalletTransfers } from "@/lib/wallets/transfers";
import { HelpDrawer } from "@/components/help-drawer";

export const instant = false;

export const metadata = {
  title: "Beranda",
};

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

type HealthData = { statusThreshold: number; sisaPagu: number; kasRiil: number };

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

function walletChannelLabel(channel: string): string {
  return channel.toLowerCase() === "cash" ? "tunai" : channel.toLowerCase();
}

export default async function BerandaPage() {
  await connection();
  const db = getDb();
  const [data, recentTransactions, walletTransfers] = await Promise.all([
    getDashboardData(db),
    getRecentTransactions(db, 5),
    listWalletTransfers(db),
  ]);

  const health = HEALTH[data.status];
  const divisions = data.divisions.filter((division) => division.items.length > 0);

  return (
    <div className="space-y-4 sm:space-y-6">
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
        actions={
          <span className="hidden sm:block">
            <Link href="/transactions?tambah=1" className={buttonStyles()}>
              <Plus className="size-4" aria-hidden />
              Tambah transaksi
            </Link>
          </span>
        }
      />

      <section className="relative overflow-hidden rounded-card bg-primary p-5 text-white sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm text-white/75">Uang kas sekarang</p>
            <p className="mt-1 font-mono text-4xl font-semibold tracking-tight tabular-nums">
              {formatRupiah(data.kasRiil)}
            </p>
          </div>
          <StatusBadge tone={health.tone} dot>
            {health.label}
          </StatusBadge>
        </div>

        <p className="mt-3 max-w-lg text-sm leading-6 text-white/80">{health.sentence(data)}</p>

        <div className="mt-5 grid grid-cols-1 gap-3 border-t border-white/15 pt-4 sm:grid-cols-3">
          {data.wallets.map((wallet) => (
            <div key={wallet.id} className="min-w-0">
              <p className="truncate text-sm text-white/65">
                Kas {wallet.holderName} ({walletChannelLabel(wallet.channel)})
              </p>
              <p className="mt-0.5 font-mono text-base font-semibold tabular-nums">
                {formatRupiah(wallet.balance)}
              </p>
            </div>
          ))}
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
          <WalletTransferModal wallets={data.wallets} nextPath="/" variant="hero" />
        </div>

        <div
          aria-hidden
          className="pointer-events-none absolute -right-12 -top-12 size-44 rounded-full bg-accent-glow/20 blur-2xl"
        />
      </section>

      <div className="grid gap-4 sm:grid-cols-2">
        <StatCard
          label="Sisa anggaran"
          value={formatRupiah(data.sisaPagu)}
          hint="Anggaran yang belum terpakai di semua bidang."
          icon={<Wallet className="size-5" aria-hidden />}
        />
        <StatCard
          label="Kas jika semua sisa anggaran terpakai"
          value={formatRupiah(data.simulationBalance)}
          hint="Perkiraan, bukan saldo. Dihitung dari uang kas sekarang dikurangi sisa anggaran."
          tone="estimate"
        />
      </div>

      <WalletTransferList transfers={walletTransfers} nextPath="/" />

      <section>
        <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-ink">Anggaran per bidang</h2>
            <p className="text-sm text-muted">Ketuk bidang untuk melihat rincian item.</p>
          </div>
          {data.overbudgetCount > 0 ? (
            <StatusBadge tone="danger">{data.overbudgetCount} item melebihi anggaran</StatusBadge>
          ) : (
            <StatusBadge tone="success">Semua sesuai anggaran</StatusBadge>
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
                division.totalPagu > 0 ? (division.totalRealisasi / division.totalPagu) * 100 : 0;
              const overbudget = division.totalRealisasi > division.totalPagu;
              return (
                <details
                  key={division.division}
                  className="group rounded-card border border-line bg-surface"
                >
                  <summary className="cursor-pointer list-none px-4 py-3.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-semibold text-ink">{division.division}</p>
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
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        {overbudget ? (
                          <StatusBadge tone="danger">Melebihi anggaran</StatusBadge>
                        ) : null}
                        <ChevronDown
                          className="size-5 text-muted transition-transform group-open:rotate-180"
                          aria-hidden
                        />
                      </div>
                    </div>
                    <Progress
                      value={percentage}
                      tone={overbudget ? "danger" : "accent"}
                      label={`Pemakaian anggaran ${division.division}`}
                    />
                  </summary>

                  <div className="border-t border-line px-4 py-3">
                    {division.items.length === 0 ? (
                      <p className="text-sm text-muted">Belum ada item anggaran di bidang ini.</p>
                    ) : (
                      <ul className="space-y-2">
                        <li className="hidden px-3 text-sm text-muted sm:grid sm:grid-cols-[minmax(0,1.6fr)_repeat(3,minmax(0,1fr))] sm:gap-3">
                          <span>Item</span>
                          <span className="text-right">Anggaran</span>
                          <span className="text-right">Terpakai</span>
                          <span className="text-right">Sisa</span>
                        </li>
                        {division.items.map((item) => (
                          <li
                            key={item.id}
                            className="rounded-control bg-canvas px-3 py-2.5 sm:grid sm:grid-cols-[minmax(0,1.6fr)_repeat(3,minmax(0,1fr))] sm:items-center sm:gap-3"
                          >
                            <div className="min-w-0">
                              <p className="truncate font-medium text-ink">{item.itemName}</p>
                              <p className="text-sm text-muted">
                                <span className="font-mono tabular-nums">{item.qty}</span>{" "}
                                {item.unit} ×{" "}
                                <span className="font-mono tabular-nums">
                                  {formatRupiah(item.unitPrice)}
                                </span>
                              </p>
                            </div>
                            <p className="text-sm text-muted sm:text-right">
                              <span className="sm:hidden">Anggaran: </span>
                              <span className="font-mono tabular-nums">
                                {formatRupiah(item.totalBudget)}
                              </span>
                            </p>
                            <p className="text-sm text-muted sm:text-right">
                              <span className="sm:hidden">Terpakai: </span>
                              <span className="font-mono tabular-nums">
                                {formatRupiah(item.realization)}
                              </span>
                            </p>
                            <p className="text-sm font-medium text-ink sm:text-right">
                              <span className="sm:hidden">Sisa: </span>
                              <span className="font-mono tabular-nums">
                                {formatRupiah(item.remaining)}
                              </span>
                            </p>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </details>
              );
            })}
          </div>
        )}
      </section>

      <section>
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold tracking-tight text-ink">Transaksi terbaru</h2>
          <Link
            href="/transactions"
            className="inline-flex h-11 items-center gap-1 rounded-control px-2 text-sm font-semibold text-primary hover:bg-primary-soft"
          >
            Lihat semua
          </Link>
        </div>

        {recentTransactions.length === 0 ? (
          <EmptyState
            icon={<SlidersHorizontal className="size-5" aria-hidden />}
            title="Belum ada transaksi"
            description="Tambah transaksi pertama untuk mulai mencatat uang kas."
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
                      className={`grid size-10 shrink-0 place-items-center rounded-full ${
                        isIncome
                          ? "bg-success-soft text-success"
                          : isExpense
                            ? "bg-danger-soft text-danger"
                            : "bg-canvas text-muted"
                      }`}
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
                    <MoneyText
                      value={isExpense ? -transaction.totalAmount : transaction.totalAmount}
                      tone={isIncome ? "positive" : isExpense ? "negative" : "muted"}
                      signed={transaction.type !== "ADJUSTMENT"}
                      className="shrink-0 text-sm font-semibold"
                    />
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </section>
    </div>
  );
}
