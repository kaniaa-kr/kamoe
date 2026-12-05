import { afterAll, beforeAll, beforeEach, describe, expect, it } from "bun:test";
import { eq } from "drizzle-orm";
import { POST as importRoute } from "../app/api/import/route";
import { EVENT_DAYS } from "../lib/constants";
import {
  DONUT_TOP_N,
  INCOME_SOURCE_KEYS,
  classifyIncomeSource,
  getDashboardCharts,
  listDatesInclusive,
  toDonutSlices,
} from "../lib/dashboard/charts";
import { getDashboardData } from "../lib/dashboard/queries";
import type { Db } from "../lib/db";
import { transactions, walletTransfers, wallets } from "../lib/db/schema";
import { getWalletBalances } from "../lib/wallets/balance";
import { validSessionCookie } from "./helpers/auth";
import { closeTestDatabase, getTestDb, resetTestDatabase, setupTestDatabase } from "./helpers/db";
import { FIXTURE_PATH, assertFixtureIntegrity } from "./helpers/fixture";
import { buildImportRequest } from "./helpers/import-request";

const INCOME_TOTAL = 7_100_000;
const EXPENSE_TOTAL = 5_254_500;
const INITIAL_TOTAL = 2_051_400;
const KAS_RIIL = 3_896_900;

function sum(values: number[]): number {
  return values.reduce((acc, value) => acc + value, 0);
}

async function importCanonical(): Promise<void> {
  await assertFixtureIntegrity();
  const cookie = await validSessionCookie();
  const request = await buildImportRequest({
    filePath: FIXTURE_PATH,
    initialBalanceMuni: INITIAL_TOTAL,
    initialBalanceRiri: 0,
    cookie,
  });
  const response = await importRoute(request);
  if (response.status !== 200) {
    throw new Error(`Impor kanonik gagal dengan HTTP ${response.status}.`);
  }
}

async function walletByName(db: Db, holderName: string) {
  const [row] = await db.select().from(wallets).where(eq(wallets.holderName, holderName));
  if (!row) throw new Error(`Kantong ${holderName} tidak ditemukan.`);
  return row;
}

async function initialBalanceTotal(db: Db): Promise<number> {
  const rows = await db.select().from(wallets);
  return sum(rows.map((row) => row.initialBalance));
}

async function kasRiilFromWallets(db: Db): Promise<number> {
  const balances = await getWalletBalances(db);
  return sum(balances.map((row) => row.balance));
}

describe("dashboard charts — setelah impor kanonik", () => {
  beforeAll(async () => {
    await setupTestDatabase();
  });

  beforeEach(async () => {
    await resetTestDatabase();
    await importCanonical();
  });

  afterAll(async () => {
    await closeTestDatabase();
  });

  it("batang harian menjumlahkan pemasukan Rp7.100.000 dan pengeluaran Rp5.254.500", async () => {
    const charts = await getDashboardCharts(getTestDb());

    expect(charts.totalIncome).toBe(INCOME_TOTAL);
    expect(charts.totalExpense).toBe(EXPENSE_TOTAL);
    expect(sum(charts.dailyFlow.map((point) => point.income))).toBe(INCOME_TOTAL);
    expect(sum(charts.dailyFlow.map((point) => point.expense))).toBe(EXPENSE_TOTAL);
  });

  it("deret harian kontinu tanpa lompatan tanggal", async () => {
    const charts = await getDashboardCharts(getTestDb());
    const dates = charts.dailyFlow.map((point) => point.date);

    expect(dates.length).toBeGreaterThan(0);
    expect(charts.dailyRangeTruncated).toBe(false);
    for (let index = 1; index < dates.length; index += 1) {
      const diffDays =
        (Date.parse(`${dates[index]}T00:00:00Z`) - Date.parse(`${dates[index - 1]}T00:00:00Z`)) /
        86_400_000;
      expect(diffDays).toBe(1);
    }
  });

  it("mode per tahap acara selalu lima tahap berurutan dan memakai event_day apa adanya", async () => {
    const charts = await getDashboardCharts(getTestDb());

    expect(charts.eventFlow.map((point) => point.eventDay)).toEqual([...EVENT_DAYS]);
    expect(sum(charts.eventFlow.map((point) => point.income))).toBe(INCOME_TOTAL);
    expect(sum(charts.eventFlow.map((point) => point.expense))).toBe(EXPENSE_TOTAL);
    // AT-01 memastikan seluruh transaksi impor berada pada tahap Pra-Acara.
    expect(charts.eventFlow.find((point) => point.eventDay === "Pra-Acara")?.expense).toBe(
      EXPENSE_TOTAL,
    );
  });

  it("irisan donut pengeluaran dan pemasukan masing-masing sama dengan total", async () => {
    const charts = await getDashboardCharts(getTestDb());

    expect(sum(charts.expenseByDivision.map((slice) => slice.amount))).toBe(EXPENSE_TOTAL);
    expect(sum(charts.incomeBySource.map((slice) => slice.amount))).toBe(INCOME_TOTAL);
    expect(charts.expenseByDivision.length).toBeLessThanOrEqual(DONUT_TOP_N + 1);
    expect(charts.expenseByDivision.filter((slice) => slice.isOther).length).toBeLessThanOrEqual(1);
  });

  it("identitas kas: saldo awal + pemasukan − pengeluaran + penyesuaian = Kas Riil", async () => {
    const db = getTestDb();
    const charts = await getDashboardCharts(db);
    const initial = await initialBalanceTotal(db);
    const kasRiil = await kasRiilFromWallets(db);
    const dashboard = await getDashboardData(db);

    expect(initial).toBe(INITIAL_TOTAL);
    expect(kasRiil).toBe(KAS_RIIL);
    expect(dashboard.kasRiil).toBe(kasRiil);
    expect(initial + charts.totalIncome - charts.totalExpense + charts.adjustmentTotal).toBe(
      kasRiil,
    );
  });

  it("penyesuaian cek kas tidak masuk batang, tetapi masuk identitas kas", async () => {
    const db = getTestDb();
    const muni = await walletByName(db, "Muni (Tunai)");
    await db.insert(transactions).values({
      transactionDate: "2026-12-10",
      eventDay: "Pra-Acara",
      type: "ADJUSTMENT",
      division: "Bendahara",
      walletId: muni.id,
      totalAmount: 50_000,
      notes: "[Muni (Tunai)] uji penyesuaian",
      source: "MANUAL",
      receiptImageUrls: [],
      isDeleted: false,
      updatedAt: new Date(),
    });

    const charts = await getDashboardCharts(db);
    const initial = await initialBalanceTotal(db);
    const kasRiil = await kasRiilFromWallets(db);

    expect(charts.adjustmentTotal).toBe(50_000);
    expect(charts.adjustmentCount).toBe(1);
    expect(charts.totalIncome).toBe(INCOME_TOTAL);
    expect(charts.totalExpense).toBe(EXPENSE_TOTAL);
    expect(kasRiil).toBe(KAS_RIIL + 50_000);
    expect(initial + charts.totalIncome - charts.totalExpense + charts.adjustmentTotal).toBe(
      kasRiil,
    );
  });

  it("pemindahan saldo antar-kantong tidak mengubah grafik maupun Kas Riil", async () => {
    const db = getTestDb();
    const before = await getDashboardCharts(db);
    const kasBefore = await kasRiilFromWallets(db);

    const tunai = await walletByName(db, "Muni (Tunai)");
    const dana = await walletByName(db, "Muni (DANA)");
    await db.insert(walletTransfers).values({
      fromWalletId: tunai.id,
      toWalletId: dana.id,
      amount: 500_000,
      transferDate: "2026-12-10",
      notes: "uji pindah saldo",
      isDeleted: false,
    });

    const after = await getDashboardCharts(db);
    const kasAfter = await kasRiilFromWallets(db);

    expect(after.totalIncome).toBe(before.totalIncome);
    expect(after.totalExpense).toBe(before.totalExpense);
    expect(after.dailyFlow).toEqual(before.dailyFlow);
    expect(after.eventFlow).toEqual(before.eventFlow);
    expect(after.expenseByDivision).toEqual(before.expenseByDivision);
    expect(after.incomeBySource).toEqual(before.incomeBySource);
    expect(kasAfter).toBe(kasBefore);
  });
});

describe("dashboard charts — tanpa transaksi", () => {
  beforeAll(async () => {
    await setupTestDatabase();
  });

  beforeEach(async () => {
    await resetTestDatabase();
  });

  afterAll(async () => {
    await closeTestDatabase();
  });

  it("mengembalikan data kosong dan nol saat belum ada transaksi", async () => {
    const charts = await getDashboardCharts(getTestDb());

    expect(charts.dailyFlow).toEqual([]);
    expect(charts.dailyRangeTruncated).toBe(false);
    expect(charts.eventFlow.map((point) => point.eventDay)).toEqual([...EVENT_DAYS]);
    expect(charts.eventFlow.every((point) => point.income === 0 && point.expense === 0)).toBe(true);
    expect(charts.expenseByDivision).toEqual([]);
    expect(charts.incomeBySource).toEqual([]);
    expect(charts.totalIncome).toBe(0);
    expect(charts.totalExpense).toBe(0);
    expect(charts.adjustmentTotal).toBe(0);
  });
});

describe("dashboard charts — fungsi murni", () => {
  it("mengklasifikasikan sumber pemasukan sesuai payment_type dan role", () => {
    expect(INCOME_SOURCE_KEYS).toHaveLength(4);
    expect(classifyIncomeSource("HTM", "panitia")).toBe("HTM_PANITIA");
    expect(classifyIncomeSource("HTM", "peserta")).toBe("HTM_PESERTA");
    expect(classifyIncomeSource("HTM", null)).toBe("LAINNYA");
    expect(classifyIncomeSource("RABES_1", "panitia")).toBe("IURAN_RAPAT");
    expect(classifyIncomeSource("RATEK", null)).toBe("IURAN_RAPAT");
    expect(classifyIncomeSource("LAINNYA", null)).toBe("LAINNYA");
    expect(classifyIncomeSource(null, null)).toBe("LAINNYA");
  });

  it("membuat deret tanggal inklusif lintas bulan", () => {
    expect(listDatesInclusive("2026-12-30", "2027-01-02")).toEqual([
      "2026-12-30",
      "2026-12-31",
      "2027-01-01",
      "2027-01-02",
    ]);
  });

  it("memotong irisan di atas topN menjadi Bidang lain dan tetap menjaga total", () => {
    const entries = Array.from({ length: 7 }, (_, index) => ({
      key: `D${index}`,
      label: `D${index}`,
      amount: (index + 1) * 100,
    }));
    const slices = toDonutSlices(entries, DONUT_TOP_N);

    expect(slices).toHaveLength(DONUT_TOP_N + 1);
    expect(slices[slices.length - 1]?.isOther).toBe(true);
    expect(sum(slices.map((slice) => slice.amount))).toBe(sum(entries.map((e) => e.amount)));
  });
});
