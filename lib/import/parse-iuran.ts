import type ExcelJS from "exceljs";
import { ImportError } from "./errors";
import { cellNumber, cellText, findColumnByLabel, findHeaderRow } from "./normalize";

export type IuranRow = {
  name: string;
  division: string;
  rabes1Paid: boolean;
  rabes2Paid: boolean;
  ratekPaid: boolean;
};

const PANITIA_COUNT = 56;

export function parseIuran(sheet: ExcelJS.Worksheet): {
  headerRow: number;
  rows: IuranRow[];
} {
  const headerRow = findHeaderRow(sheet, ["NO", "NAMA", "BIDANG", "RABES 1", "RABES 2", "RATEK"]);

  const noColumn = findColumnByLabel(sheet, headerRow, "NO");
  const nameColumn = findColumnByLabel(sheet, headerRow, "NAMA");
  const divisionColumn = findColumnByLabel(sheet, headerRow, "BIDANG");
  const rabes1Column = findColumnByLabel(sheet, headerRow, "RABES 1", 3);
  const rabes2Column = findColumnByLabel(sheet, headerRow, "RABES 2", 3);
  const ratekColumn = findColumnByLabel(sheet, headerRow, "RATEK", 3);

  let startRow = 0;
  for (let row = headerRow + 1; row <= headerRow + 5; row += 1) {
    if (cellNumber(sheet, row, noColumn) === 1) {
      startRow = row;
      break;
    }
  }
  if (!startRow) {
    throw new ImportError(422, "INVALID_IURAN", "Baris data Iuran nomor 1 tidak ditemukan.");
  }

  const rows: IuranRow[] = [];
  for (let index = 1; index <= PANITIA_COUNT; index += 1) {
    const row = startRow + index - 1;
    const no = cellNumber(sheet, row, noColumn);
    if (no !== index) {
      throw new ImportError(
        422,
        "INVALID_IURAN",
        `Baris Iuran nomor ${index} tidak ditemukan atau tidak berurutan (baris ${row}).`,
      );
    }
    const name = cellText(sheet, row, nameColumn);
    if (!name) {
      throw new ImportError(422, "INVALID_IURAN", `Nama panitia kosong pada baris ${row}.`);
    }
    rows.push({
      name,
      division: cellText(sheet, row, divisionColumn),
      rabes1Paid: (cellNumber(sheet, row, rabes1Column) ?? 0) > 0,
      rabes2Paid: (cellNumber(sheet, row, rabes2Column) ?? 0) > 0,
      ratekPaid: (cellNumber(sheet, row, ratekColumn) ?? 0) > 0,
    });
  }

  return { headerRow, rows };
}
