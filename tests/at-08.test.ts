import { afterAll, beforeAll, beforeEach, describe, expect, it } from "bun:test";
import ExcelJS from "exceljs";
import JSZip from "jszip";
import { GET as lpjRoute } from "../app/api/export/lpj/route";
import { GET as receiptsRoute } from "../app/api/export/receipts/route";
import { sanitizeFileName } from "../lib/export/sanitize";
import { validSessionCookie } from "./helpers/auth";
import { closeTestDatabase, resetTestDatabase, setupTestDatabase } from "./helpers/db";
import { insertMember } from "./helpers/members";
import { insertTransactionWithItems, setWalletBalance } from "./helpers/transactions";

function cellText(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === "object") {
    if ("text" in value && typeof value.text === "string") return value.text;
    if ("result" in value) return String(value.result ?? "");
    return JSON.stringify(value);
  }
  return String(value).trim();
}

function cellNumber(value: ExcelJS.CellValue): number | null {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "number") return value;
  const parsed = Number(String(value).replace(/[^0-9.-]/g, ""));
  return Number.isFinite(parsed) ? parsed : null;
}

function findRow(sheet: ExcelJS.Worksheet, predicate: (row: ExcelJS.Row) => boolean) {
  let found: ExcelJS.Row | undefined;
  sheet.eachRow((row) => {
    if (!found && predicate(row)) found = row;
  });
  return found;
}

function rowValues(row: ExcelJS.Row): string[] {
  const values: string[] = [];
  const count = Math.max(row.cellCount, 10);
  for (let index = 1; index <= count; index += 1) {
    values.push(cellText(row.getCell(index).value));
  }
  return values;
}

describe("AT-08 — ekspor LPJ Excel", () => {
  beforeAll(async () => {
    await setupTestDatabase();
  });

  beforeEach(async () => {
    await resetTestDatabase();
  });

  afterAll(async () => {
    await closeTestDatabase();
  });

  async function seedLpjData() {
    const muni = await setWalletBalance("Muni (Tunai)", 2_000_000);
    await setWalletBalance("Riri", 51_400);

    const panitia = await insertMember({
      name: "Panitia AT-08",
      role: "panitia",
      division: "Konsumsi",
      htmStatus: "PARTIAL",
      htmPaidAmount: 30_000,
      htmPaidAt: "2026-12-10",
      htmPaymentMethod: "Cash",
      rabes1Paid: true,
      rabes2Paid: false,
      ratekPaid: true,
    });
    await insertMember({
      name: "Peserta AT-08",
      role: "peserta",
      division: null,
      htmStatus: "PAID",
      htmPaidAmount: 85_000,
      htmPaidAt: "2026-12-12",
      htmPaymentMethod: "Transfer",
    });

    await insertTransactionWithItems(
      {
        transactionDate: "2026-12-01",
        type: "DEBET",
        division: "Bendahara",
        memberId: panitia.id,
        paymentType: "HTM",
        walletId: muni.id,
        totalAmount: 100_000,
        receiptCode: null,
      },
      [
        {
          description: "HTM Panitia - Panitia AT-08",
          qty: 1,
          unit: "Orang",
          unitPrice: 100_000,
          subtotal: 100_000,
        },
      ],
    );

    const multi = await insertTransactionWithItems(
      {
        transactionDate: "2026-12-02",
        type: "KREDIT",
        division: "Konsumsi",
        receiptCode: "Nota Konsumsi 3.1",
        walletId: muni.id,
        totalAmount: 150_000,
        source: "MANUAL",
        receiptImageUrls: ["data:image/jpeg;base64,a3VudG8="],
      },
      [
        {
          description: "Konsumsi Makan",
          qty: 1,
          unit: "Paket",
          unitPrice: 100_000,
          subtotal: 100_000,
        },
        {
          description: "Konsumsi Air",
          qty: 2,
          unit: "Dus",
          unitPrice: 25_000,
          subtotal: 50_000,
        },
      ],
    );

    const debet = await insertTransactionWithItems(
      {
        transactionDate: "2026-12-03",
        type: "DEBET",
        division: "Bendahara",
        memberId: null,
        paymentType: "LAINNYA",
        walletId: muni.id,
        totalAmount: 20_000,
        receiptCode: null,
        receiptImageUrls: ["data:image/jpeg;base64,ZGViZXQ="],
      },
      [
        {
          description: "Dana fakultas",
          qty: 1,
          unit: "Paket",
          unitPrice: 20_000,
          subtotal: 20_000,
        },
      ],
    );

    await insertTransactionWithItems(
      {
        transactionDate: "2026-12-04",
        type: "ADJUSTMENT",
        division: "Bendahara",
        receiptCode: null,
        walletId: muni.id,
        totalAmount: -30_000,
        notes: "[Riri] Uang kembalian konsumsi belum tercatat",
        source: "MANUAL",
      },
      [
        {
          description: "Penyesuaian Opname: [Riri] Uang kembalian konsumsi belum tercatat",
          qty: 1,
          unit: "Penyesuaian",
          unitPrice: -30_000,
          subtotal: -30_000,
        },
      ],
    );

    return { muni, panitia, multi, debet };
  }

  it("menghasilkan workbook dengan saldo akhir, rendering multi-item, dan rekap", async () => {
    await seedLpjData();
    const cookie = await validSessionCookie();

    const response = await lpjRoute(
      new Request("http://localhost/api/export/lpj", { headers: { cookie } }),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("spreadsheetml");
    expect(response.headers.get("content-disposition")).toContain(
      "LPJ_KEUANGAN_OUTBOUND_PMKM_PARTISI_2026_",
    );

    const buffer = Buffer.from(await response.arrayBuffer());
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer as unknown as ExcelJS.Buffer);

    const transparansi = workbook.worksheets[0];
    expect(transparansi.name.startsWith("Transparansi Dana Outbound + PM")).toBe(true);

    const header = rowValues(transparansi.getRow(1));
    expect(header.slice(0, 10)).toEqual([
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

    const opening = rowValues(transparansi.getRow(2));
    expect(opening[2]).toBe("Sisa Dana PARTISI 2 2026");
    expect(cellNumber(transparansi.getRow(2).getCell(10).value)).toBe(2_051_400);

    const makan = findRow(
      transparansi,
      (row) => cellText(row.getCell(3).value) === "Konsumsi Makan",
    );
    const air = findRow(transparansi, (row) => cellText(row.getCell(3).value) === "Konsumsi Air");
    expect(makan).toBeDefined();
    expect(air).toBeDefined();

    expect(cellText(makan!.getCell(7).value)).toBe("Nota Konsumsi 3.1");
    expect(cellNumber(makan!.getCell(8).value)).toBeNull();
    expect(cellNumber(makan!.getCell(9).value)).toBeNull();
    expect(cellNumber(makan!.getCell(10).value)).toBe(2_151_400);

    expect(cellText(air!.getCell(7).value)).toBe("");
    expect(cellNumber(air!.getCell(8).value)).toBeNull();
    expect(cellNumber(air!.getCell(9).value)).toBe(150_000);
    expect(cellNumber(air!.getCell(10).value)).toBe(2_001_400);

    const adjustment = findRow(transparansi, (row) =>
      cellText(row.getCell(3).value).startsWith("Penyesuaian Opname:"),
    );
    expect(adjustment).toBeDefined();
    expect(cellNumber(adjustment!.getCell(8).value)).toBeNull();
    expect(cellNumber(adjustment!.getCell(9).value)).toBe(30_000);
    expect(cellNumber(adjustment!.getCell(10).value)).toBe(1_991_400);

    let lastSaldo = 0;
    transparansi.eachRow((row) => {
      const saldo = cellNumber(row.getCell(10).value);
      if (saldo !== null) lastSaldo = saldo;
    });
    expect(lastSaldo).toBe(1_991_400);

    const rincian = workbook.getWorksheet("Rincian Biaya Outbound + PMKM");
    expect(rincian).toBeDefined();
    const rincianText = rowValues(rincian!.getRow(1)).join("|");
    expect(rincianText).toContain("KUITANSI");
    expect(
      findRow(rincian!, (row) => cellText(row.getCell(3).value) === "Konsumsi Makan"),
    ).toBeDefined();
    expect(
      findRow(rincian!, (row) => cellText(row.getCell(3).value) === "Konsumsi Air"),
    ).toBeDefined();
    expect(
      findRow(rincian!, (row) => cellText(row.getCell(3).value).includes("Penyesuaian Opname")),
    ).toBeUndefined();
    expect(
      findRow(rincian!, (row) => cellText(row.getCell(3).value) === "Total Biaya Konsumsi"),
    ).toBeDefined();
    expect(
      findRow(rincian!, (row) =>
        cellText(row.getCell(1).value).toUpperCase().includes("TOTAL DANA YANG DIGUNAKAN"),
      ),
    ).toBeDefined();

    const rekap = workbook.getWorksheet("Rekap HTM & Iuran");
    expect(rekap).toBeDefined();
    const panitiaRow = findRow(rekap!, (row) => cellText(row.getCell(2).value) === "Panitia AT-08");
    expect(panitiaRow).toBeDefined();
    expect(cellText(panitiaRow!.getCell(4).value)).toBe("PARTIAL");
    expect(cellNumber(panitiaRow!.getCell(5).value)).toBe(30_000);
    expect(cellNumber(panitiaRow!.getCell(6).value)).toBe(55_000);
    expect(cellText(panitiaRow!.getCell(9).value)).toBe("Lunas");
    expect(cellText(panitiaRow!.getCell(10).value)).toBe("Belum");
    expect(cellText(panitiaRow!.getCell(11).value)).toBe("Lunas");

    const pesertaRow = findRow(rekap!, (row) => cellText(row.getCell(2).value) === "Peserta AT-08");
    expect(pesertaRow).toBeDefined();
    expect(cellText(pesertaRow!.getCell(3).value)).toBe("PAID");
    expect(cellNumber(pesertaRow!.getCell(4).value)).toBe(85_000);
    expect(cellNumber(pesertaRow!.getCell(5).value)).toBe(0);
  });

  it("membuat ZIP bukti dengan sanitasi nama file dan folder yang benar", async () => {
    const { multi, debet } = await seedLpjData();
    const cookie = await validSessionCookie();

    const response = await receiptsRoute(
      new Request("http://localhost/api/export/receipts", { headers: { cookie } }),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("zip");
    expect(response.headers.get("content-disposition")).toContain("ARSIP_BUKTI");

    const zip = await JSZip.loadAsync(Buffer.from(await response.arrayBuffer()));
    const entries = Object.keys(zip.files).filter((name) => !zip.files[name].dir);
    expect(entries).toContain(
      `01_Nota_Pengeluaran/Nota_Konsumsi_3.1_${multi.transaction.transactionDate}_1.jpg`,
    );
    expect(entries).toContain(
      `02_Bukti_Pemasukan/DEBET_Dana_fakultas_${debet.transaction.transactionDate}_1.jpg`,
    );
  });

  it("menyediakan fungsi sanitasi nama file sesuai PRD", () => {
    expect(sanitizeFileName("Nota Konsumsi 3.1")).toBe("Nota_Konsumsi_3.1");
    expect(sanitizeFileName("a..b / c")).toBe("a.b__c");
    expect(sanitizeFileName("../../etc/passwd")).toBe(".etcpasswd");
  });
});
