import type ExcelJS from "exceljs";
import { ImportError } from "./errors";

export function rawCellValue(
  sheet: ExcelJS.Worksheet,
  rowNumber: number,
  columnNumber: number,
): unknown {
  const value = sheet.getRow(rowNumber).getCell(columnNumber).value;
  if (value && typeof value === "object") {
    if (value instanceof Date) return value;
    if ("richText" in value && Array.isArray(value.richText)) {
      return value.richText.map((part) => part.text).join("");
    }
    if ("text" in value) return value.text;
    if ("result" in value) return value.result;
  }
  return value;
}

export function cellText(
  sheet: ExcelJS.Worksheet,
  rowNumber: number,
  columnNumber: number,
): string {
  const value = rawCellValue(sheet, rowNumber, columnNumber);
  if (value == null) return "";
  return String(value).replace(/\s+/g, " ").trim();
}

export function cellNumber(
  sheet: ExcelJS.Worksheet,
  rowNumber: number,
  columnNumber: number,
): number | null {
  const value = rawCellValue(sheet, rowNumber, columnNumber);
  if (value == null || value === "") return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;

  let text = String(value).trim();
  if (!text || text === "-") return null;

  let negative = false;
  if (text.startsWith("(") && text.endsWith(")")) {
    negative = true;
    text = text.slice(1, -1);
  }

  text = text.replace(/rp/gi, "").replace(/\s/g, "");
  if (text.includes(",")) {
    text = text.replace(/\./g, "").replace(",", ".");
  } else if ((text.match(/\./g) ?? []).length > 1) {
    text = text.replace(/\./g, "");
  } else if (/^\d{1,3}(\.\d{3})+$/.test(text)) {
    text = text.replace(/\./g, "");
  }

  const parsed = Number(text);
  if (!Number.isFinite(parsed)) return null;
  return negative ? -parsed : parsed;
}

function formatJakartaDate(date: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

export function cellDate(
  sheet: ExcelJS.Worksheet,
  rowNumber: number,
  columnNumber: number,
): string | null {
  const value = rawCellValue(sheet, rowNumber, columnNumber);
  if (value == null || value === "") return null;

  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return formatJakartaDate(value);
  }

  if (typeof value === "number" && Number.isFinite(value)) {
    const excelEpoch = Date.UTC(1899, 11, 30);
    const date = new Date(excelEpoch + Math.round(value) * 24 * 60 * 60 * 1000);
    return date.toISOString().slice(0, 10);
  }

  const text = String(value).trim();
  const iso = text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (iso) return text;

  const dmy = text.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmy) {
    const day = dmy[1].padStart(2, "0");
    const month = dmy[2].padStart(2, "0");
    return `${dmy[3]}-${month}-${day}`;
  }

  const parsed = new Date(text);
  if (!Number.isNaN(parsed.getTime())) {
    return formatJakartaDate(parsed);
  }
  return null;
}

export function normalizeHeader(value: string): string {
  return value.replace(/\s+/g, " ").trim().toUpperCase();
}

export function findHeaderRow(
  sheet: ExcelJS.Worksheet,
  requiredLabels: string[],
  maxScanRows = 12,
): number {
  const required = requiredLabels.map(normalizeHeader);
  for (let rowNumber = 1; rowNumber <= Math.min(maxScanRows, sheet.rowCount); rowNumber += 1) {
    const labels = new Set<string>();
    for (let column = 1; column <= sheet.columnCount; column += 1) {
      const text = cellText(sheet, rowNumber, column);
      if (text) labels.add(normalizeHeader(text));
    }
    if (required.every((label) => labels.has(label))) {
      return rowNumber;
    }
  }

  throw new ImportError(
    422,
    "INVALID_HEADER",
    `Header sheet "${sheet.name}" tidak ditemukan. Kolom wajib: ${requiredLabels.join(", ")}.`,
  );
}

export function findColumnByLabel(
  sheet: ExcelJS.Worksheet,
  headerRow: number,
  label: string,
  occurrence = 1,
): number {
  const target = normalizeHeader(label);
  let found = 0;
  for (let column = 1; column <= sheet.columnCount; column += 1) {
    if (normalizeHeader(cellText(sheet, headerRow, column)) === target) {
      found += 1;
      if (found === occurrence) return column;
    }
  }
  throw new ImportError(
    422,
    "INVALID_HEADER",
    `Kolom "${label}" (kemunculan ${occurrence}) tidak ditemukan di sheet "${sheet.name}".`,
  );
}

export function isTotalLabel(value: string): boolean {
  return normalizeHeader(value).startsWith("TOTAL");
}

export function isBlankKuitansi(value: string): boolean {
  return value.trim() === "" || value.trim() === "-";
}
