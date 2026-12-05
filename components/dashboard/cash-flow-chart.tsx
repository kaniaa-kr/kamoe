"use client";

import Link from "next/link";
import { useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { DailyFlowPoint, EventFlowPoint } from "@/lib/dashboard/charts";
import { formatRupiah } from "@/lib/format";
import { cn } from "@/lib/utils";
import { formatCompactRupiah, formatDayLabel, formatDayLong } from "./chart-format";
import { usePrefersReducedMotion } from "./use-prefers-reduced-motion";

type Mode = "daily" | "event";

type Row = {
  label: string;
  fullLabel: string;
  income: number;
  expense: number;
  expenseNeg: number;
};

type TooltipEntry = { payload?: Row };

type Props = {
  daily: DailyFlowPoint[];
  dailyTruncated: boolean;
  event: EventFlowPoint[];
  totalIncome: number;
  totalExpense: number;
  adjustmentTotal: number;
  adjustmentCount: number;
};

const SCROLL_THRESHOLD = 14;
const BAR_SLOT_PX = 28;

const MODES: { value: Mode; label: string }[] = [
  { value: "daily", label: "Per hari" },
  { value: "event", label: "Per tahap acara" },
];

function toRows(mode: Mode, daily: DailyFlowPoint[], event: EventFlowPoint[]): Row[] {
  if (mode === "daily") {
    return daily.map((point) => ({
      label: formatDayLabel(point.date),
      fullLabel: formatDayLong(point.date),
      income: point.income,
      expense: point.expense,
      expenseNeg: -point.expense,
    }));
  }
  return event.map((point) => ({
    label: point.eventDay,
    fullLabel: point.eventDay,
    income: point.income,
    expense: point.expense,
    expenseNeg: -point.expense,
  }));
}

function FlowTooltip({ active, payload }: { active?: boolean; payload?: TooltipEntry[] }) {
  const row = payload?.[0]?.payload;
  if (!active || !row) return null;
  return (
    <div className="rounded-control border border-line bg-surface px-3 py-2 text-sm shadow-md">
      <p className="font-semibold text-ink">{row.fullLabel}</p>
      <p className="mt-1 font-mono tabular-nums text-success">
        Pemasukan {formatRupiah(row.income)}
      </p>
      <p className="font-mono tabular-nums text-danger">Pengeluaran {formatRupiah(row.expense)}</p>
    </div>
  );
}

export function CashFlowChart({
  daily,
  dailyTruncated,
  event,
  totalIncome,
  totalExpense,
  adjustmentTotal,
  adjustmentCount,
}: Props) {
  const [mode, setMode] = useState<Mode>("daily");
  const reduced = usePrefersReducedMotion();

  const rows = toRows(mode, daily, event);
  const hasData = rows.some((row) => row.income > 0 || row.expense > 0);
  const scrollable = rows.length > SCROLL_THRESHOLD;
  const modeLabel = mode === "daily" ? "per hari" : "per tahap acara";
  const summary = `Arus kas ${modeLabel}: total pemasukan ${formatRupiah(totalIncome)}, total pengeluaran ${formatRupiah(totalExpense)}.`;

  return (
    <section
      aria-labelledby="cash-flow-title"
      className="rounded-card border border-line bg-surface p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="cash-flow-title" className="text-lg font-semibold tracking-tight text-ink">
            Arus kas
          </h2>
          <p className="text-sm text-muted">Pemasukan naik, pengeluaran turun.</p>
        </div>

        <div
          role="group"
          aria-label="Mode grafik"
          className="inline-flex rounded-control bg-canvas p-1"
        >
          {MODES.map((option) => {
            const active = mode === option.value;
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={active}
                onClick={() => setMode(option.value)}
                className={cn(
                  "h-11 rounded-control px-3 text-sm font-semibold transition-colors",
                  active ? "bg-surface text-ink shadow-sm" : "text-muted hover:text-ink",
                )}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      </div>

      <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted">
        <li className="flex items-center gap-2">
          <span
            aria-hidden
            className="size-3 rounded-sm"
            style={{ backgroundColor: "var(--chart-1)" }}
          />
          <span aria-hidden>▲</span> Pemasukan{" "}
          <span className="font-mono tabular-nums text-ink">{formatRupiah(totalIncome)}</span>
        </li>
        <li className="flex items-center gap-2">
          <span
            aria-hidden
            className="size-3 rounded-sm"
            style={{ backgroundColor: "var(--chart-4)" }}
          />
          <span aria-hidden>▼</span> Pengeluaran{" "}
          <span className="font-mono tabular-nums text-ink">{formatRupiah(totalExpense)}</span>
        </li>
      </ul>

      {hasData ? (
        <div
          role="img"
          aria-label={summary}
          className="mt-4 h-[220px] overflow-x-auto sm:h-[260px]"
        >
          <div
            className="h-full"
            style={{ minWidth: scrollable ? rows.length * BAR_SLOT_PX : undefined }}
          >
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={rows}
                stackOffset="sign"
                margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
              >
                <CartesianGrid vertical={false} stroke="var(--border)" />
                <XAxis
                  dataKey="label"
                  interval="preserveStartEnd"
                  tickLine={false}
                  axisLine={false}
                  tick={{ fontSize: 12, fill: "var(--text-muted)" }}
                />
                <YAxis
                  width={56}
                  tickLine={false}
                  axisLine={false}
                  tick={{ fontSize: 12, fill: "var(--text-muted)" }}
                  tickFormatter={(value) => formatCompactRupiah(Number(value))}
                />
                <ReferenceLine y={0} stroke="var(--border)" />
                <Tooltip
                  cursor={{ fill: "var(--accent-soft)" }}
                  content={(props) => (
                    <FlowTooltip
                      active={props.active}
                      payload={props.payload as unknown as TooltipEntry[]}
                    />
                  )}
                />
                <Bar
                  dataKey="income"
                  stackId="flow"
                  fill="var(--chart-1)"
                  isAnimationActive={!reduced}
                />
                <Bar
                  dataKey="expenseNeg"
                  stackId="flow"
                  fill="var(--chart-4)"
                  isAnimationActive={!reduced}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      ) : (
        <div className="mt-4 rounded-control bg-canvas px-4 py-8 text-center">
          <p className="text-sm text-muted">
            Belum ada transaksi untuk ditampilkan. Impor data atau catat transaksi pertama.
          </p>
          <Link
            href="/transactions?tambah=1"
            className="mt-3 inline-flex h-11 items-center rounded-control bg-primary px-4 text-sm font-semibold text-white"
          >
            Tambah transaksi
          </Link>
        </div>
      )}

      {mode === "daily" && dailyTruncated ? (
        <p className="mt-3 text-sm text-muted">
          Grafik menampilkan 366 hari terakhir. Total di atas tetap dihitung dari seluruh data.
        </p>
      ) : null}

      {adjustmentCount > 0 ? (
        <p className="mt-3 text-sm text-muted">
          Penyesuaian cek kas sebesar{" "}
          {`${adjustmentTotal < 0 ? "-" : ""}${formatRupiah(Math.abs(adjustmentTotal))}`} tidak ikut
          dihitung di grafik.
        </p>
      ) : null}
    </section>
  );
}
