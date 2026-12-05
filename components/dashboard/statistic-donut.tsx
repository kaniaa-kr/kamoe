"use client";

import { useState } from "react";
import { Cell, Pie, PieChart, ResponsiveContainer } from "recharts";
import type { DonutSlice } from "@/lib/dashboard/charts";
import { formatRupiah } from "@/lib/format";
import { cn } from "@/lib/utils";
import { usePrefersReducedMotion } from "./use-prefers-reduced-motion";

type Tab = "expense" | "income";

type Props = {
  expense: DonutSlice[];
  income: DonutSlice[];
};

const PALETTE = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
] as const;

function colorFor(slice: DonutSlice, index: number): string {
  return slice.isOther ? "var(--chart-muted)" : PALETTE[index % PALETTE.length];
}

function percentLabel(amount: number, total: number): string {
  if (total <= 0) return "0%";
  return `${((amount / total) * 100).toFixed(1).replace(".", ",")}%`;
}

export function StatisticDonut({ expense, income }: Props) {
  const [tab, setTab] = useState<Tab>("expense");
  const reduced = usePrefersReducedMotion();

  const slices = tab === "expense" ? expense : income;
  const total = slices.reduce((sum, slice) => sum + slice.amount, 0);
  const top = slices.find((slice) => !slice.isOther);
  const kind = tab === "expense" ? "Pengeluaran" : "Pemasukan";
  const summary = top
    ? `${kind} terbesar: ${top.label}, ${formatRupiah(top.amount)}. Total ${formatRupiah(total)}.`
    : `Belum ada data ${kind.toLowerCase()}.`;

  const tabs: { value: Tab; label: string }[] = [
    { value: "expense", label: "Pengeluaran" },
    { value: "income", label: "Pemasukan" },
  ];

  return (
    <section
      aria-labelledby="donut-title"
      className="rounded-card border border-line bg-surface p-4 sm:p-5"
    >
      <h2 id="donut-title" className="text-lg font-semibold tracking-tight text-ink">
        Statistik
      </h2>

      <div
        role="group"
        aria-label="Jenis statistik"
        className="mt-3 grid grid-cols-2 gap-1 rounded-control bg-canvas p-1"
      >
        {tabs.map((option) => {
          const active = tab === option.value;
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={active}
              onClick={() => setTab(option.value)}
              className={cn(
                "h-11 rounded-control text-sm font-semibold transition-colors",
                active ? "bg-surface text-ink shadow-sm" : "text-muted hover:text-ink",
              )}
            >
              {option.label}
            </button>
          );
        })}
      </div>

      {slices.length === 0 ? (
        <p className="mt-4 rounded-control bg-canvas px-4 py-8 text-center text-sm text-muted">
          Belum ada data {kind.toLowerCase()} untuk ditampilkan.
        </p>
      ) : (
        <>
          <div
            role="img"
            aria-label={summary}
            className="relative mx-auto mt-4 h-[200px] w-[200px]"
          >
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={slices}
                  dataKey="amount"
                  nameKey="label"
                  innerRadius="62%"
                  outerRadius="100%"
                  stroke="none"
                  isAnimationActive={!reduced}
                >
                  {slices.map((slice, index) => (
                    <Cell key={slice.key} style={{ fill: colorFor(slice, index) }} />
                  ))}
                </Pie>
              </PieChart>
            </ResponsiveContainer>
            <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
              <div>
                <p className="text-xs text-muted">Total</p>
                <p className="font-mono text-sm font-semibold tabular-nums text-ink">
                  {formatRupiah(total)}
                </p>
              </div>
            </div>
          </div>

          <ul className="mt-4 space-y-2">
            {slices.map((slice, index) => (
              <li key={slice.key} className="flex items-center justify-between gap-3 text-sm">
                <span className="flex min-w-0 items-center gap-2">
                  <span
                    aria-hidden
                    className="size-3 shrink-0 rounded-sm"
                    style={{ backgroundColor: colorFor(slice, index) }}
                  />
                  <span className="truncate text-ink">{slice.label}</span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="font-mono tabular-nums text-muted">
                    {percentLabel(slice.amount, total)}
                  </span>{" "}
                  <span className="font-mono font-semibold tabular-nums text-ink">
                    {formatRupiah(slice.amount)}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
