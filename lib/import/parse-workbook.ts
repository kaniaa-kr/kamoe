import ExcelJS from "exceljs";
import { ImportError } from "./errors";
import { parseBudget } from "./parse-budget";
import { parseHtm } from "./parse-htm";
import { parseIuran } from "./parse-iuran";
import { parseTransparansi } from "./parse-transparansi";
import type { ParsedImport } from "./types";

export type ParseWorkbookOptions = {
  htmAmount: number;
  activePhaseCode: string;
};

function requireSheet(workbook: ExcelJS.Workbook, name: string): ExcelJS.Worksheet {
  const sheet = workbook.getWorksheet(name);
  if (!sheet) {
    throw new ImportError(422, "INVALID_WORKBOOK", `Sheet "${name}" tidak ditemukan di workbook.`);
  }
  return sheet;
}

export async function parseWorkbook(
  buffer: Buffer,
  options: ParseWorkbookOptions,
): Promise<ParsedImport> {
  const phaseCode = Number(options.activePhaseCode);
  if (!Number.isFinite(phaseCode)) {
    throw new ImportError(
      500,
      "INVALID_PHASE_CODE",
      `app_settings.active_phase_code tidak valid: ${options.activePhaseCode}.`,
    );
  }

  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(buffer as unknown as ExcelJS.Buffer);
  } catch {
    throw new ImportError(
      400,
      "INVALID_FILE",
      "File yang diunggah bukan workbook .xlsx yang valid.",
    );
  }

  const iuran = parseIuran(requireSheet(workbook, "Iuran"));
  const htm = parseHtm(requireSheet(workbook, "HTM"), options.htmAmount);
  const budget = parseBudget(requireSheet(workbook, "Dana Aman Outbound + PMKM"), phaseCode);
  const transparansi = parseTransparansi(requireSheet(workbook, "Transparansi Dana Outbound + PM"));

  const panitia = htm.members.filter((member) => member.role === "panitia");
  const peserta = htm.members.filter((member) => member.role === "peserta");

  if (panitia.length !== iuran.rows.length) {
    throw new ImportError(
      422,
      "MEMBER_MISMATCH",
      `Jumlah panitia di sheet HTM (${panitia.length}) berbeda dengan sheet Iuran (${iuran.rows.length}).`,
    );
  }

  for (let index = 0; index < panitia.length; index += 1) {
    const iuranRow = iuran.rows[index];
    const htmRow = panitia[index];
    if (iuranRow.name.toLowerCase() !== htmRow.name.toLowerCase()) {
      throw new ImportError(
        422,
        "MEMBER_MISMATCH",
        `Nama panitia baris ${index + 1} tidak cocok: Iuran "${iuranRow.name}" vs HTM "${htmRow.name}".`,
      );
    }
    htmRow.division = iuranRow.division || null;
    htmRow.rabes1Paid = iuranRow.rabes1Paid;
    htmRow.rabes2Paid = iuranRow.rabes2Paid;
    htmRow.ratekPaid = iuranRow.ratekPaid;
  }

  return {
    initialBalance: transparansi.initialBalance,
    members: [...panitia, ...peserta],
    budgetItems: budget.items,
    budgetDivisions: budget.divisions,
    transactions: transparansi.transactions,
    duplicates: [],
    headerRows: {
      iuran: iuran.headerRow,
      htm: htm.headerRow,
      budget: budget.headerRow,
      transparansi: transparansi.headerRow,
    },
  };
}
