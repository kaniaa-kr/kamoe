import type ExcelJS from "exceljs";
import { ImportError } from "./errors";
import { cellDate, cellNumber, cellText, findColumnByLabel, findHeaderRow } from "./normalize";
import type { ParsedMember } from "./types";

const PANITIA_COUNT = 56;
const PESERTA_COUNT = 86;

type HtmColumns = {
  no: number;
  tanggal: number;
  nama: number;
  harga: number;
  bukti: number;
  keterangan: number;
};

function resolveColumns(
  sheet: ExcelJS.Worksheet,
  headerRow: number,
  occurrence: number,
): HtmColumns {
  return {
    no: findColumnByLabel(sheet, headerRow, "NO", occurrence),
    tanggal: findColumnByLabel(sheet, headerRow, "TANGGAL", occurrence),
    nama: findColumnByLabel(sheet, headerRow, "NAMA", occurrence),
    harga: findColumnByLabel(sheet, headerRow, "HARGA", occurrence),
    bukti: findColumnByLabel(sheet, headerRow, "BUKTI PEMBAYARAN", occurrence),
    keterangan: findColumnByLabel(sheet, headerRow, "KETERANGAN", occurrence),
  };
}

function findDataStartRow(
  sheet: ExcelJS.Worksheet,
  columns: HtmColumns,
  headerRow: number,
): number {
  for (let row = headerRow + 1; row <= headerRow + 6; row += 1) {
    if (cellNumber(sheet, row, columns.no) === 1) return row;
  }
  throw new ImportError(422, "INVALID_HTM", "Baris data HTM nomor 1 tidak ditemukan.");
}

function classifyHtm(
  sheet: ExcelJS.Worksheet,
  row: number,
  columns: HtmColumns,
  htmAmount: number,
  role: "panitia" | "peserta",
  name: string,
): ParsedMember {
  const keterangan = cellText(sheet, row, columns.keterangan);
  const bukti = cellText(sheet, row, columns.bukti);
  const harga = cellNumber(sheet, row, columns.harga);
  const numericKeterangan = cellNumber(sheet, row, columns.keterangan);
  const lowerKeterangan = keterangan.toLowerCase();

  let htmPaidAmount = 0;
  let htmStatus: ParsedMember["htmStatus"] = "UNPAID";
  let htmReceiptNote: string | null = null;

  if (numericKeterangan !== null && numericKeterangan > 0) {
    htmPaidAmount = Math.round(numericKeterangan);
    htmStatus = htmPaidAmount >= htmAmount ? "PAID" : "PARTIAL";
  } else if (lowerKeterangan.includes("lunas") || lowerKeterangan.includes("cash")) {
    htmPaidAmount = Math.round(harga && harga > 0 ? harga : htmAmount);
    htmStatus = "PAID";
  } else if (!keterangan && bukti) {
    htmPaidAmount = 0;
    htmStatus = "PENDING_VERIFICATION";
    htmReceiptNote = bukti;
  } else if (!keterangan && !bukti) {
    htmPaidAmount = 0;
    htmStatus = "UNPAID";
  } else {
    throw new ImportError(
      422,
      "INVALID_HTM",
      `KETERANGAN HTM tidak dikenali pada baris ${row} (${name}): ${JSON.stringify(keterangan)}.`,
    );
  }

  return {
    name,
    role,
    division: null,
    htmStatus,
    htmPaidAmount,
    htmPaidAt: htmPaidAmount > 0 ? cellDate(sheet, row, columns.tanggal) : null,
    htmPaymentMethod:
      lowerKeterangan.includes("cash") || bukti.toLowerCase().includes("cash") ? "Cash" : null,
    htmReceiptNote,
    rabes1Paid: false,
    rabes2Paid: false,
    ratekPaid: false,
  };
}

export function parseHtm(
  sheet: ExcelJS.Worksheet,
  htmAmount: number,
): {
  headerRow: number;
  members: ParsedMember[];
} {
  const headerRow = findHeaderRow(sheet, [
    "NO",
    "TANGGAL",
    "NAMA",
    "HARGA",
    "BUKTI PEMBAYARAN",
    "KETERANGAN",
  ]);

  const panitiaColumns = resolveColumns(sheet, headerRow, 1);
  const pesertaColumns = resolveColumns(sheet, headerRow, 2);
  const panitiaStart = findDataStartRow(sheet, panitiaColumns, headerRow);
  const pesertaStart = findDataStartRow(sheet, pesertaColumns, headerRow);

  const members: ParsedMember[] = [];

  for (let index = 1; index <= PANITIA_COUNT; index += 1) {
    const row = panitiaStart + index - 1;
    if (cellNumber(sheet, row, panitiaColumns.no) !== index) {
      throw new ImportError(
        422,
        "INVALID_HTM",
        `Baris panitia nomor ${index} tidak ditemukan atau tidak berurutan (baris ${row}).`,
      );
    }
    const name = cellText(sheet, row, panitiaColumns.nama);
    if (!name) {
      throw new ImportError(422, "INVALID_HTM", `Nama panitia kosong pada baris ${row}.`);
    }
    members.push(classifyHtm(sheet, row, panitiaColumns, htmAmount, "panitia", name));
  }

  for (let index = 1; index <= PESERTA_COUNT; index += 1) {
    const row = pesertaStart + index - 1;
    if (cellNumber(sheet, row, pesertaColumns.no) !== index) {
      throw new ImportError(
        422,
        "INVALID_HTM",
        `Baris peserta nomor ${index} tidak ditemukan atau tidak berurutan (baris ${row}).`,
      );
    }
    const name = cellText(sheet, row, pesertaColumns.nama);
    if (!name) {
      throw new ImportError(422, "INVALID_HTM", `Nama peserta kosong pada baris ${row}.`);
    }
    members.push(classifyHtm(sheet, row, pesertaColumns, htmAmount, "peserta", name));
  }

  return { headerRow, members };
}
