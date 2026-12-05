import ExcelJS from "exceljs";
import { asc, eq, inArray } from "drizzle-orm";
import type { Db } from "../db";
import { getAppSettings } from "../db/settings";
import {
  members,
  transactionItems,
  transactions,
  wallets,
  type Member,
  type Transaction,
  type TransactionItem,
} from "../db/schema";
import { DIVISIONS } from "../constants";

const MONEY_FORMAT = "#,##0";
const SHEET_TRANSPARANSI = "Transparansi Dana Outbound + PMKM";
const SHEET_RINCIAN = "Rincian Biaya Outbound + PMKM";
const SHEET_REKAP = "Rekap HTM & Iuran";

export type LpjExportOptions = {
  now?: Date;
};

function formatDate(isoDate: string): string {
  const [year, month, day] = isoDate.split("-");
  if (!year || !month || !day) return isoDate;
  return `${day}/${month}/${year}`;
}

function styleHeader(row: ExcelJS.Row): void {
  row.font = { bold: true };
  row.eachCell((cell) => {
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE2E8F0" } };
    cell.border = { bottom: { style: "thin", color: { argb: "FF94A3B8" } } };
  });
}

function money(cell: ExcelJS.Cell): void {
  cell.numFmt = MONEY_FORMAT;
}

function addTransactionAudit(
  workbook: ExcelJS.Workbook,
  transactionRows: Transaction[],
  itemsByTransaction: Map<string, TransactionItem[]>,
  walletInitialTotal: number,
): void {
  const sheet = workbook.addWorksheet(SHEET_TRANSPARANSI);
  sheet.columns = [
    { width: 14 },
    { width: 18 },
    { width: 38 },
    { width: 10 },
    { width: 12 },
    { width: 16 },
    { width: 24 },
    { width: 16 },
    { width: 16 },
    { width: 18 },
  ];

  const header = sheet.addRow([
    "TANGGAL (DD/MM/YYYY)",
    "BIDANG",
    "URAIAN",
    "BANYAK",
    "SATUAN",
    "HARGA SATUAN",
    "KUITANSI",
    "DEBET",
    "KREDIT",
    "SALDO",
  ]);
  styleHeader(header);

  const opening = sheet.addRow([
    null,
    null,
    "Sisa Dana PARTISI 2 2026",
    null,
    null,
    null,
    null,
    null,
    null,
    walletInitialTotal,
  ]);
  money(opening.getCell(10));

  let runningBalance = walletInitialTotal;

  for (const transaction of transactionRows) {
    const items = itemsByTransaction.get(transaction.id) ?? [];
    const fallbackItems: TransactionItem[] =
      items.length > 0
        ? items
        : [
            {
              id: transaction.id,
              transactionId: transaction.id,
              budgetItemId: null,
              description: transaction.notes ?? `Transaksi ${transaction.type}`,
              qty: 1,
              unit: "Buah",
              unitPrice: transaction.totalAmount,
              subtotal: transaction.totalAmount,
            },
          ];

    const debit =
      transaction.type === "DEBET"
        ? transaction.totalAmount
        : transaction.type === "ADJUSTMENT" && transaction.totalAmount > 0
          ? transaction.totalAmount
          : 0;
    const credit =
      transaction.type === "KREDIT"
        ? transaction.totalAmount
        : transaction.type === "ADJUSTMENT" && transaction.totalAmount < 0
          ? Math.abs(transaction.totalAmount)
          : 0;
    const nextBalance = runningBalance + debit - credit;

    fallbackItems.forEach((item, index) => {
      const isFirst = index === 0;
      const isLast = index === fallbackItems.length - 1;
      const row = sheet.addRow([
        formatDate(transaction.transactionDate),
        transaction.division,
        item.description,
        item.qty,
        item.unit,
        item.unitPrice,
        isFirst ? transaction.receiptCode : null,
        isLast && debit !== 0 ? debit : null,
        isLast && credit !== 0 ? credit : null,
        isLast ? nextBalance : runningBalance,
      ]);
      money(row.getCell(6));
      money(row.getCell(8));
      money(row.getCell(9));
      money(row.getCell(10));
    });

    runningBalance = nextBalance;
  }

  sheet.views = [{ state: "frozen", ySplit: 1 }];
}

function addExpenseDetail(
  workbook: ExcelJS.Workbook,
  transactionRows: Transaction[],
  itemsByTransaction: Map<string, TransactionItem[]>,
  memberRows: Member[],
): void {
  const sheet = workbook.addWorksheet(SHEET_RINCIAN);
  sheet.columns = [
    { width: 8 },
    { width: 14 },
    { width: 38 },
    { width: 10 },
    { width: 12 },
    { width: 16 },
    { width: 16 },
    { width: 24 },
  ];

  const header = sheet.addRow([
    "NO",
    "TANGGAL",
    "URAIAN",
    "BANYAK",
    "SATUAN",
    "HARGA SATUAN",
    "JUMLAH",
    "KUITANSI",
  ]);
  styleHeader(header);

  const kreditRows = transactionRows.filter((transaction) => transaction.type === "KREDIT");
  let totalKredit = 0;

  for (const division of DIVISIONS) {
    let number = 0;
    let divisionTotal = 0;

    for (const transaction of kreditRows.filter((row) => row.division === division)) {
      for (const item of itemsByTransaction.get(transaction.id) ?? []) {
        number += 1;
        divisionTotal += item.subtotal;
        totalKredit += item.subtotal;
        const row = sheet.addRow([
          number,
          formatDate(transaction.transactionDate),
          item.description,
          item.qty,
          item.unit,
          item.unitPrice,
          item.subtotal,
          transaction.receiptCode,
        ]);
        money(row.getCell(6));
        money(row.getCell(7));
      }
    }

    const subtotal = sheet.addRow([
      null,
      null,
      `Total Biaya ${division}`,
      null,
      null,
      null,
      divisionTotal,
      null,
    ]);
    subtotal.font = { bold: true };
    money(subtotal.getCell(7));
  }

  const memberById = new Map(memberRows.map((member) => [member.id, member]));
  let hmsi = 0;
  let panitia = 0;
  let peserta = 0;
  for (const transaction of transactionRows) {
    if (transaction.type !== "DEBET") continue;
    if (!transaction.memberId) {
      hmsi += transaction.totalAmount;
      continue;
    }
    const role = memberById.get(transaction.memberId)?.role;
    if (role === "panitia") panitia += transaction.totalAmount;
    else if (role === "peserta") peserta += transaction.totalAmount;
    else hmsi += transaction.totalAmount;
  }

  sheet.addRow([]);
  const summaryRows: [string, number][] = [
    ["TOTAL DANA YANG DIGUNAKAN", totalKredit],
    ["PEMASUKAN DARI HMSI/FAKULTAS", hmsi],
    ["PEMASUKAN DARI PANITIA", panitia],
    ["PEMASUKAN DARI PESERTA", peserta],
  ];
  for (const [label, value] of summaryRows) {
    const row = sheet.addRow([label, null, null, null, null, null, value, null]);
    row.font = { bold: true };
    money(row.getCell(7));
  }

  sheet.views = [{ state: "frozen", ySplit: 1 }];
}

function paidLabel(value: boolean): string {
  return value ? "Lunas" : "Belum";
}

function addMemberRecap(workbook: ExcelJS.Workbook, memberRows: Member[], htmAmount: number): void {
  const sheet = workbook.addWorksheet(SHEET_REKAP);
  sheet.columns = [
    { width: 6 },
    { width: 28 },
    { width: 18 },
    { width: 20 },
    { width: 16 },
    { width: 14 },
    { width: 16 },
    { width: 12 },
    { width: 10 },
    { width: 10 },
    { width: 10 },
  ];

  const panitiaRows = memberRows
    .filter((member) => member.role === "panitia")
    .sort((a, b) => a.name.localeCompare(b.name));
  const pesertaRows = memberRows
    .filter((member) => member.role === "peserta")
    .sort((a, b) => a.name.localeCompare(b.name));

  const panitiaHeader = sheet.addRow([
    "NO",
    "NAMA",
    "BIDANG",
    "STATUS HTM",
    "NOMINAL DIBAYAR",
    "SISA",
    "TANGGAL BAYAR",
    "METODE",
    "RABES 1",
    "RABES 2",
    "RATEK",
  ]);
  styleHeader(panitiaHeader);

  panitiaRows.forEach((member, index) => {
    const row = sheet.addRow([
      index + 1,
      member.name,
      member.division,
      member.htmStatus,
      member.htmPaidAmount,
      htmAmount - member.htmPaidAmount,
      member.htmPaidAt ? formatDate(member.htmPaidAt) : null,
      member.htmPaymentMethod,
      paidLabel(member.rabes1Paid),
      paidLabel(member.rabes2Paid),
      paidLabel(member.ratekPaid),
    ]);
    money(row.getCell(5));
    money(row.getCell(6));
  });

  sheet.addRow([]);
  const pesertaTitle = sheet.addRow(["PESERTA"]);
  pesertaTitle.font = { bold: true };

  const pesertaHeader = sheet.addRow([
    "NO",
    "NAMA",
    "STATUS HTM",
    "NOMINAL DIBAYAR",
    "SISA",
    "TANGGAL BAYAR",
    "METODE",
  ]);
  styleHeader(pesertaHeader);

  pesertaRows.forEach((member, index) => {
    const row = sheet.addRow([
      index + 1,
      member.name,
      member.htmStatus,
      member.htmPaidAmount,
      htmAmount - member.htmPaidAmount,
      member.htmPaidAt ? formatDate(member.htmPaidAt) : null,
      member.htmPaymentMethod,
    ]);
    money(row.getCell(4));
    money(row.getCell(5));
  });

  sheet.views = [{ state: "frozen", ySplit: 1 }];
}

export async function buildLpjWorkbook(
  db: Db,
  options: LpjExportOptions = {},
): Promise<{ buffer: Buffer; fileName: string }> {
  const settings = await getAppSettings(db);
  const [walletRows, transactionRows, memberRows] = await Promise.all([
    db.select().from(wallets),
    db
      .select()
      .from(transactions)
      .where(eq(transactions.isDeleted, false))
      .orderBy(asc(transactions.transactionDate), asc(transactions.createdAt)),
    db.select().from(members).orderBy(asc(members.name)),
  ]);

  const itemRows =
    transactionRows.length > 0
      ? await db
          .select()
          .from(transactionItems)
          .where(
            inArray(
              transactionItems.transactionId,
              transactionRows.map((transaction) => transaction.id),
            ),
          )
      : [];

  const itemsByTransaction = new Map<string, TransactionItem[]>();
  for (const item of itemRows) {
    const list = itemsByTransaction.get(item.transactionId) ?? [];
    list.push(item);
    itemsByTransaction.set(item.transactionId, list);
  }

  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Kamoe";
  workbook.created = options.now ?? new Date();

  const walletInitialTotal = walletRows.reduce((sum, wallet) => sum + wallet.initialBalance, 0);

  addTransactionAudit(workbook, transactionRows, itemsByTransaction, walletInitialTotal);
  addExpenseDetail(workbook, transactionRows, itemsByTransaction, memberRows);
  addMemberRecap(workbook, memberRows, settings.htmAmount);

  const buffer = Buffer.from(await workbook.xlsx.writeBuffer());
  const now = options.now ?? new Date();
  const datePart = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  })
    .format(now)
    .replace(/-/g, "");

  return {
    buffer,
    fileName: `LPJ_KEUANGAN_OUTBOUND_PMKM_PARTISI_2026_${datePart}.xlsx`,
  };
}
