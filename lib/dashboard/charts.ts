import { and, eq, inArray, sql } from "drizzle-orm";
import type { Db } from "../db";
import { EVENT_DAYS, type EventDay } from "../constants";
import { members, transactions } from "../db/schema";

export const DONUT_TOP_N = 5;
export const OTHER_SLICE_KEY = "BIDANG_LAIN";
export const OTHER_SLICE_LABEL = "Bidang lain";
export const DAILY_MAX_DAYS = 366;

export const INCOME_SOURCE_KEYS = ["HTM_PANITIA", "HTM_PESERTA", "IURAN_RAPAT", "LAINNYA"] as const;
export type IncomeSourceKey = (typeof INCOME_SOURCE_KEYS)[number];

export const INCOME_SOURCE_LABELS: Record<IncomeSourceKey, string> = {
  HTM_PANITIA: "HTM panitia",
  HTM_PESERTA: "HTM peserta",
  IURAN_RAPAT: "Iuran rapat",
  LAINNYA: "Lainnya",
};

export type FlowTotals = { income: number; expense: number };
export type DailyFlowPoint = FlowTotals & { date: string };
export type EventFlowPoint = FlowTotals & { eventDay: EventDay };
export type DonutSlice = { key: string; label: string; amount: number; isOther: boolean };

export type DashboardCharts = {
  dailyFlow: DailyFlowPoint[];
  dailyRangeTruncated: boolean;
  eventFlow: EventFlowPoint[];
  expenseByDivision: DonutSlice[];
  incomeBySource: DonutSlice[];
  totalIncome: number;
  totalExpense: number;
  adjustmentTotal: number;
  adjustmentCount: number;
};

function zeroTotals(): FlowTotals {
  return { income: 0, expense: 0 };
}

export function classifyIncomeSource(
  paymentType: string | null,
  role: string | null,
): IncomeSourceKey {
  if (paymentType === "HTM") {
    if (role === "panitia") return "HTM_PANITIA";
    if (role === "peserta") return "HTM_PESERTA";
    return "LAINNYA";
  }
  if (paymentType === "RABES_1" || paymentType === "RABES_2" || paymentType === "RATEK") {
    return "IURAN_RAPAT";
  }
  return "LAINNYA";
}

export function listDatesInclusive(start: string, end: string): string[] {
  const dates: string[] = [];
  const cursor = new Date(`${start}T00:00:00Z`);
  const last = new Date(`${end}T00:00:00Z`).getTime();
  while (cursor.getTime() <= last) {
    dates.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return dates;
}

export function buildDailyRange(points: Map<string, FlowTotals>): {
  points: DailyFlowPoint[];
  truncated: boolean;
} {
  const keys = [...points.keys()].sort();
  if (keys.length === 0) return { points: [], truncated: false };

  let dates = listDatesInclusive(keys[0], keys[keys.length - 1]);
  let truncated = false;
  if (dates.length > DAILY_MAX_DAYS) {
    dates = dates.slice(dates.length - DAILY_MAX_DAYS);
    truncated = true;
  }

  return {
    points: dates.map((date) => ({ date, ...(points.get(date) ?? zeroTotals()) })),
    truncated,
  };
}

export function toDonutSlices(
  entries: ReadonlyArray<{ key: string; label: string; amount: number }>,
  topN: number = DONUT_TOP_N,
): DonutSlice[] {
  const sorted = entries.filter((entry) => entry.amount > 0).sort((a, b) => b.amount - a.amount);
  const head: DonutSlice[] = sorted.slice(0, topN).map((entry) => ({ ...entry, isOther: false }));
  const rest = sorted.slice(topN);
  if (rest.length > 0) {
    head.push({
      key: OTHER_SLICE_KEY,
      label: OTHER_SLICE_LABEL,
      amount: rest.reduce((total, entry) => total + entry.amount, 0),
      isOther: true,
    });
  }
  return head;
}

export async function getDashboardCharts(db: Db): Promise<DashboardCharts> {
  const activeFilter = eq(transactions.isDeleted, false);
  const flowTypes = inArray(transactions.type, ["DEBET", "KREDIT"]);

  const [dailyRows, eventRows, divisionRows, incomeRows, adjustmentRows] = await Promise.all([
    db
      .select({
        date: transactions.transactionDate,
        type: transactions.type,
        total: sql<number>`coalesce(sum(${transactions.totalAmount}), 0)`.mapWith(Number),
      })
      .from(transactions)
      .where(and(activeFilter, flowTypes))
      .groupBy(transactions.transactionDate, transactions.type),

    db
      .select({
        eventDay: transactions.eventDay,
        type: transactions.type,
        total: sql<number>`coalesce(sum(${transactions.totalAmount}), 0)`.mapWith(Number),
      })
      .from(transactions)
      .where(and(activeFilter, flowTypes))
      .groupBy(transactions.eventDay, transactions.type),

    db
      .select({
        division: transactions.division,
        total: sql<number>`coalesce(sum(${transactions.totalAmount}), 0)`.mapWith(Number),
      })
      .from(transactions)
      .where(and(activeFilter, eq(transactions.type, "KREDIT")))
      .groupBy(transactions.division),

    db
      .select({
        paymentType: transactions.paymentType,
        role: members.role,
        total: sql<number>`coalesce(sum(${transactions.totalAmount}), 0)`.mapWith(Number),
      })
      .from(transactions)
      .leftJoin(members, eq(transactions.memberId, members.id))
      .where(and(activeFilter, eq(transactions.type, "DEBET")))
      .groupBy(transactions.paymentType, members.role),

    db
      .select({
        total: sql<number>`coalesce(sum(${transactions.totalAmount}), 0)`.mapWith(Number),
        count: sql<number>`count(*)`.mapWith(Number),
      })
      .from(transactions)
      .where(and(activeFilter, eq(transactions.type, "ADJUSTMENT"))),
  ]);

  const dailyMap = new Map<string, FlowTotals>();
  let totalIncome = 0;
  let totalExpense = 0;
  for (const row of dailyRows) {
    const point = dailyMap.get(row.date) ?? zeroTotals();
    if (row.type === "DEBET") {
      point.income += row.total;
      totalIncome += row.total;
    } else {
      point.expense += row.total;
      totalExpense += row.total;
    }
    dailyMap.set(row.date, point);
  }
  const daily = buildDailyRange(dailyMap);

  const eventMap = new Map<string, FlowTotals>();
  for (const row of eventRows) {
    const point = eventMap.get(row.eventDay) ?? zeroTotals();
    if (row.type === "DEBET") point.income += row.total;
    else point.expense += row.total;
    eventMap.set(row.eventDay, point);
  }
  const eventFlow: EventFlowPoint[] = EVENT_DAYS.map((eventDay) => ({
    eventDay,
    ...(eventMap.get(eventDay) ?? zeroTotals()),
  }));

  const expenseByDivision = toDonutSlices(
    divisionRows.map((row) => ({ key: row.division, label: row.division, amount: row.total })),
  );

  const incomeTotals = new Map<IncomeSourceKey, number>();
  for (const row of incomeRows) {
    const key = classifyIncomeSource(row.paymentType, row.role);
    incomeTotals.set(key, (incomeTotals.get(key) ?? 0) + row.total);
  }
  const incomeBySource = toDonutSlices(
    INCOME_SOURCE_KEYS.map((key) => ({
      key,
      label: INCOME_SOURCE_LABELS[key],
      amount: incomeTotals.get(key) ?? 0,
    })),
  );

  const adjustment = adjustmentRows[0] ?? { total: 0, count: 0 };

  return {
    dailyFlow: daily.points,
    dailyRangeTruncated: daily.truncated,
    eventFlow,
    expenseByDivision,
    incomeBySource,
    totalIncome,
    totalExpense,
    adjustmentTotal: adjustment.total,
    adjustmentCount: adjustment.count,
  };
}
