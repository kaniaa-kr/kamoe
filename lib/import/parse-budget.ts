import type ExcelJS from "exceljs";
import { DIVISIONS, type Division } from "../constants";
import { ImportError } from "./errors";
import { cellNumber, cellText, findColumnByLabel, findHeaderRow, isTotalLabel } from "./normalize";
import type { ParsedBudgetItem } from "./types";

function assertDivision(value: string, row: number): Division {
  if (!(DIVISIONS as readonly string[]).includes(value)) {
    throw new ImportError(
      422,
      "INVALID_BUDGET",
      `BIDANG "${value}" pada baris ${row} bukan salah satu dari 8 bidang.`,
    );
  }
  return value as Division;
}

export function parseBudget(
  sheet: ExcelJS.Worksheet,
  phaseCode: number,
): {
  headerRow: number;
  items: ParsedBudgetItem[];
  divisions: Division[];
} {
  const headerRow = findHeaderRow(sheet, [
    "NO",
    "BIDANG",
    "URAIAN",
    "BANYAK",
    "SATUAN",
    "HARGA SATUAN",
    "JUMLAH",
  ]);

  const noColumn = findColumnByLabel(sheet, headerRow, "NO");
  const divisionColumn = findColumnByLabel(sheet, headerRow, "BIDANG");
  const itemColumn = findColumnByLabel(sheet, headerRow, "URAIAN");
  const qtyColumn = findColumnByLabel(sheet, headerRow, "BANYAK");
  const unitColumn = findColumnByLabel(sheet, headerRow, "SATUAN");
  const unitPriceColumn = findColumnByLabel(sheet, headerRow, "HARGA SATUAN");
  const totalColumn = findColumnByLabel(sheet, headerRow, "JUMLAH");

  let startRow = 0;
  for (let row = headerRow + 1; row <= headerRow + 5; row += 1) {
    if (cellNumber(sheet, row, noColumn) === 1) {
      startRow = row;
      break;
    }
  }
  if (!startRow) {
    throw new ImportError(422, "INVALID_BUDGET", "Baris data Dana Aman nomor 1 tidak ditemukan.");
  }

  const items: ParsedBudgetItem[] = [];
  const divisions: Division[] = [];
  let currentDivision: Division | null = null;
  const lastRow = Math.min(sheet.rowCount, startRow + 200);

  for (let row = startRow; row <= lastRow; row += 1) {
    const divisionText = cellText(sheet, row, divisionColumn);
    if (divisionText && !isTotalLabel(divisionText)) {
      const division = assertDivision(divisionText, row);
      if (!divisions.includes(division)) divisions.push(division);
      currentDivision = division;
    }

    const itemName = cellText(sheet, row, itemColumn);
    if (!itemName || isTotalLabel(itemName)) continue;
    if (!currentDivision) {
      throw new ImportError(
        422,
        "INVALID_BUDGET",
        `BIDANG kosong pada baris Dana Aman ${row} setelah forward-fill.`,
      );
    }

    const qty = cellNumber(sheet, row, qtyColumn);
    const unitPrice = cellNumber(sheet, row, unitPriceColumn);
    const totalBudget = cellNumber(sheet, row, totalColumn);
    if (qty === null || qty <= 0 || unitPrice === null || unitPrice < 0 || totalBudget === null) {
      throw new ImportError(
        422,
        "INVALID_BUDGET",
        `Data nominal Dana Aman tidak valid pada baris ${row} (${itemName}).`,
      );
    }

    items.push({
      phaseCode,
      division: currentDivision,
      itemName,
      qty,
      unit: cellText(sheet, row, unitColumn) || "Buah",
      unitPrice: Math.round(unitPrice),
      totalBudget: Math.round(totalBudget),
      sourceRow: row,
    });
  }

  if (divisions.length !== DIVISIONS.length) {
    throw new ImportError(
      422,
      "INVALID_BUDGET",
      `Dana Aman harus memuat 8 grup bidang. Ditemukan: ${divisions.join(", ")}.`,
    );
  }

  return { headerRow, items, divisions };
}
