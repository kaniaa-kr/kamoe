import { createHash } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import path from "node:path";
import ExcelJS from "exceljs";

export const FIXTURE_FILENAME = "PEMBUKUAN PARTISI 2026 .xlsx";
export const FIXTURE_PATH = path.join(process.cwd(), "docs", FIXTURE_FILENAME);
export const FIXTURE_SHA256 = "2b5cf0097e7248bedd8875d1c7db1af1102d4380e3bb5ed191a1be5a5afa9aaa";

export async function readFixtureBuffer(): Promise<Buffer> {
  const file = Bun.file(FIXTURE_PATH);
  if (!(await file.exists())) {
    throw new Error(
      `Fixture tidak ditemukan di ${FIXTURE_PATH}. Salin file Excel asli ke docs/ sebelum menjalankan tes.`,
    );
  }
  return Buffer.from(await file.arrayBuffer());
}

export async function fixtureSha256(): Promise<string> {
  return createHash("sha256")
    .update(await readFixtureBuffer())
    .digest("hex");
}

export async function assertFixtureIntegrity(): Promise<void> {
  const actual = await fixtureSha256();
  if (actual !== FIXTURE_SHA256) {
    throw new Error(`Hash fixture berubah. Expected ${FIXTURE_SHA256}, actual ${actual}.`);
  }
}

/**
 * Membuat salinan sementara file asli dan menyisipkan duplikat KUITANSI
 * pada baris 20 sheet Transparansi. File asli tidak pernah disentuh.
 */
export async function createDuplicateKuitansiFixture(): Promise<{
  filePath: string;
  cleanup: () => Promise<void>;
}> {
  const buffer = await readFixtureBuffer();
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer as unknown as ExcelJS.Buffer);

  const sheet = workbook.getWorksheet("Transparansi Dana Outbound + PM");
  if (!sheet) {
    throw new Error("Sheet Transparansi Dana Outbound + PM tidak ditemukan.");
  }

  const row = sheet.getRow(20);
  const cell = row.getCell(8);
  const original = cell.value == null ? "" : String(cell.value).trim();
  if (original !== "") {
    throw new Error(
      `Baris 20 kolom KUITANSI diharapkan kosong untuk skenario AT-10, tetapi berisi ${JSON.stringify(original)}.`,
    );
  }
  cell.value = "Nota Sekretaris 3.1";

  const dir = await mkdtemp(path.join("/tmp/opencode", "kamoe-at10-"));
  const filePath = path.join(dir, FIXTURE_FILENAME);
  await workbook.xlsx.writeFile(filePath);

  return {
    filePath,
    cleanup: async () => {
      await rm(dir, { recursive: true, force: true });
    },
  };
}
