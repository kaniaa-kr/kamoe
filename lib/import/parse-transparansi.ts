import type ExcelJS from "exceljs";
import { DIVISIONS, mapEventDay, type Division } from "../constants";
import { ImportError, type DuplicateKuitansi } from "./errors";
import {
  cellDate,
  cellNumber,
  cellText,
  findColumnByLabel,
  findHeaderRow,
  isBlankKuitansi,
  isTotalLabel,
} from "./normalize";
import type { ParsedTransaction } from "./types";

type RawRow = {
  row: number;
  date: string;
  division: Division;
  description: string;
  qty: number | null;
  unit: string;
  unitPrice: number | null;
  receiptCode: string | null;
  debet: number;
  kredit: number;
};

type Group = {
  type: "DEBET" | "KREDIT";
  date: string;
  division: Division;
  receiptCode: string | null;
  rows: RawRow[];
};

function assertDivision(value: string, row: number): Division {
  if (!(DIVISIONS as readonly string[]).includes(value)) {
    throw new ImportError(
      422,
      "INVALID_TRANSPARANSI",
      `BIDANG "${value}" pada baris ${row} bukan salah satu dari 8 bidang.`,
    );
  }
  return value as Division;
}

export function parseTransparansi(sheet: ExcelJS.Worksheet): {
  headerRow: number;
  initialBalance: number;
  transactions: ParsedTransaction[];
} {
  const headerRow = findHeaderRow(sheet, [
    "TANGGAL",
    "BIDANG",
    "URAIAN",
    "BANYAK",
    "SATUAN",
    "HARGA SATUAN",
    "KUITANSI",
    "DEBET",
    "KREDIT",
  ]);

  const dateColumn = findColumnByLabel(sheet, headerRow, "TANGGAL");
  const divisionColumn = findColumnByLabel(sheet, headerRow, "BIDANG");
  const descriptionColumn = findColumnByLabel(sheet, headerRow, "URAIAN");
  const qtyColumn = findColumnByLabel(sheet, headerRow, "BANYAK");
  const unitColumn = findColumnByLabel(sheet, headerRow, "SATUAN");
  const unitPriceColumn = findColumnByLabel(sheet, headerRow, "HARGA SATUAN");
  const receiptColumn = findColumnByLabel(sheet, headerRow, "KUITANSI");
  const debetColumn = findColumnByLabel(sheet, headerRow, "DEBET");
  const kreditColumn = findColumnByLabel(sheet, headerRow, "KREDIT");

  let lastDate: string | null = null;
  let lastDivision: string | null = null;
  let initialBalance: number | null = null;
  let blankStreak = 0;
  const groups: Group[] = [];
  const lastRow = Math.min(sheet.rowCount, headerRow + 300);

  for (let row = headerRow + 1; row <= lastRow; row += 1) {
    const description = cellText(sheet, row, descriptionColumn);
    if (!description) {
      blankStreak += 1;
      if (blankStreak > 20) break;
      continue;
    }
    blankStreak = 0;

    const divisionText = cellText(sheet, row, divisionColumn);
    if (isTotalLabel(description) || isTotalLabel(divisionText)) continue;

    const dateText = cellDate(sheet, row, dateColumn);
    if (dateText) lastDate = dateText;
    if (divisionText) lastDivision = divisionText;

    const date = lastDate;
    const divisionRaw = lastDivision;
    if (!date) {
      throw new ImportError(
        422,
        "INVALID_TRANSPARANSI",
        `TANGGAL kosong pada baris ${row} setelah forward-fill.`,
      );
    }
    if (!divisionRaw) {
      throw new ImportError(
        422,
        "INVALID_TRANSPARANSI",
        `BIDANG kosong pada baris ${row} setelah forward-fill.`,
      );
    }

    const debet = cellNumber(sheet, row, debetColumn) ?? 0;
    const kredit = cellNumber(sheet, row, kreditColumn) ?? 0;

    if (description.includes("Sisa Dana PARTISI 2")) {
      if (initialBalance !== null) {
        throw new ImportError(
          422,
          "INVALID_TRANSPARANSI",
          "Baris Sisa Dana PARTISI 2 muncul lebih dari sekali.",
        );
      }
      if (debet <= 0) {
        throw new ImportError(
          422,
          "INVALID_TRANSPARANSI",
          `Nilai Sisa Dana PARTISI 2 tidak valid pada baris ${row}.`,
        );
      }
      initialBalance = Math.round(debet);
      continue;
    }

    if (debet > 0 && kredit > 0) {
      throw new ImportError(
        422,
        "INVALID_TRANSPARANSI",
        `Baris ${row} memiliki DEBET dan KREDIT sekaligus.`,
      );
    }
    if (debet <= 0 && kredit <= 0) {
      throw new ImportError(
        422,
        "INVALID_TRANSPARANSI",
        `Baris ${row} tidak memiliki nominal DEBET/KREDIT.`,
      );
    }

    const type: "DEBET" | "KREDIT" = debet > 0 ? "DEBET" : "KREDIT";
    const division = type === "DEBET" ? "Bendahara" : assertDivision(divisionRaw, row);
    const receiptText = cellText(sheet, row, receiptColumn);
    const receiptCode = type === "DEBET" || isBlankKuitansi(receiptText) ? null : receiptText;

    const rawRow: RawRow = {
      row,
      date,
      division,
      description,
      qty: cellNumber(sheet, row, qtyColumn),
      unit: cellText(sheet, row, unitColumn) || "Buah",
      unitPrice: cellNumber(sheet, row, unitPriceColumn),
      receiptCode,
      debet: Math.round(debet),
      kredit: Math.round(kredit),
    };

    if (type === "DEBET") {
      groups.push({ type, date, division, receiptCode: null, rows: [rawRow] });
      continue;
    }

    const previous = groups.at(-1);
    if (
      receiptCode !== null &&
      previous &&
      previous.type === "KREDIT" &&
      previous.receiptCode === receiptCode &&
      previous.date === date &&
      previous.division === division
    ) {
      previous.rows.push(rawRow);
    } else {
      groups.push({ type, date, division, receiptCode, rows: [rawRow] });
    }
  }

  if (initialBalance === null) {
    throw new ImportError(
      422,
      "INVALID_TRANSPARANSI",
      "Baris Sisa Dana PARTISI 2 tidak ditemukan pada sheet Transparansi.",
    );
  }

  const duplicates: DuplicateKuitansi[] = [];
  const byCode = new Map<string, Group[]>();
  for (const group of groups) {
    if (!group.receiptCode) continue;
    const list = byCode.get(group.receiptCode) ?? [];
    list.push(group);
    byCode.set(group.receiptCode, list);
  }
  for (const [code, codeGroups] of byCode) {
    if (codeGroups.length > 1) {
      duplicates.push({
        code,
        rows: codeGroups.flatMap((group) => group.rows.map((raw) => raw.row)).sort((a, b) => a - b),
      });
    }
  }
  if (duplicates.length > 0) {
    throw new ImportError(
      422,
      "DUPLICATE_KUITANSI",
      `Kode KUITANSI duplikat antar-grup: ${duplicates.map((dup) => dup.code).join(", ")}.`,
      { duplicates },
    );
  }

  const transactions: ParsedTransaction[] = groups.map((group) => {
    const items = group.rows.map((raw) => {
      if (group.type === "DEBET") {
        const amount = raw.debet;
        return {
          description: raw.description,
          qty: 1,
          unit: raw.unit,
          unitPrice: amount,
          subtotal: amount,
          sourceRow: raw.row,
        };
      }

      if (raw.unitPrice === null || raw.unitPrice < 0 || raw.qty === null || raw.qty <= 0) {
        return {
          description: raw.description,
          qty: 1,
          unit: raw.unit,
          unitPrice: raw.kredit,
          subtotal: raw.kredit,
          sourceRow: raw.row,
        };
      }

      const subtotal = Math.round(raw.qty * raw.unitPrice);
      if (Math.abs(subtotal - raw.kredit) > 1) {
        throw new ImportError(
          422,
          "INVALID_TRANSPARANSI",
          `Subtotal baris ${raw.row} (${subtotal}) tidak sama dengan KREDIT (${raw.kredit}).`,
        );
      }
      return {
        description: raw.description,
        qty: raw.qty,
        unit: raw.unit,
        unitPrice: Math.round(raw.unitPrice),
        subtotal,
        sourceRow: raw.row,
      };
    });

    const totalAmount = items.reduce((sum, item) => sum + item.subtotal, 0);
    const sheetTotal = group.rows.reduce(
      (sum, raw) => sum + (group.type === "DEBET" ? raw.debet : raw.kredit),
      0,
    );
    if (totalAmount !== sheetTotal) {
      throw new ImportError(
        422,
        "INVALID_TRANSPARANSI",
        `Total transaksi baris ${group.rows.map((raw) => raw.row).join(", ")} tidak konsisten.`,
      );
    }

    return {
      transactionDate: group.date,
      eventDay: mapEventDay(group.date),
      type: group.type,
      division: group.division,
      receiptCode: group.receiptCode,
      totalAmount,
      items,
      sourceRows: group.rows.map((raw) => raw.row),
    };
  });

  return { headerRow, initialBalance, transactions };
}
