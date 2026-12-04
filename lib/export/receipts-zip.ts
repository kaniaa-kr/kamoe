import JSZip from "jszip";
import { eq, inArray } from "drizzle-orm";
import type { Db } from "../db";
import { transactionItems, transactions, type TransactionItem } from "../db/schema";
import { ExportError } from "./errors";
import { sanitizeFileName } from "./sanitize";

const KREDIT_FOLDER = "01_Nota_Pengeluaran";
const DEBET_FOLDER = "02_Bukti_Pemasukan";

function shortId(id: string): string {
  return id.replace(/-/g, "").slice(0, 8);
}

function decodeDataUrl(url: string): Buffer {
  const comma = url.indexOf(",");
  if (comma < 0) throw new ExportError(422, "INVALID_DATA_URL", "Data URL bukti tidak valid.");
  const metadata = url.slice(5, comma);
  const payload = url.slice(comma + 1);
  return metadata.includes(";base64")
    ? Buffer.from(payload, "base64")
    : Buffer.from(decodeURIComponent(payload), "utf8");
}

async function readReceiptBytes(url: string): Promise<Buffer> {
  if (url.startsWith("data:")) return decodeDataUrl(url);

  let response: Response;
  try {
    response = await fetch(url);
  } catch (error) {
    throw new ExportError(
      502,
      "RECEIPT_FETCH_FAILED",
      `Gagal mengunduh bukti dari penyimpanan: ${(error as Error).message}`,
    );
  }
  if (!response.ok) {
    throw new ExportError(
      502,
      "RECEIPT_FETCH_FAILED",
      `Gagal mengunduh bukti (HTTP ${response.status}): ${url}`,
    );
  }
  return Buffer.from(await response.arrayBuffer());
}

function uniqueName(used: Set<string>, name: string): string {
  if (!used.has(name)) {
    used.add(name);
    return name;
  }
  const dot = name.lastIndexOf(".");
  const base = dot > 0 ? name.slice(0, dot) : name;
  const extension = dot > 0 ? name.slice(dot) : "";
  let counter = 2;
  while (used.has(`${base}_${counter}${extension}`)) counter += 1;
  const resolved = `${base}_${counter}${extension}`;
  used.add(resolved);
  return resolved;
}

export async function buildReceiptsZip(
  db: Db,
  options: { now?: Date } = {},
): Promise<{ buffer: Buffer; fileName: string }> {
  const transactionRows = await db
    .select()
    .from(transactions)
    .where(eq(transactions.isDeleted, false));

  const withReceipts = transactionRows.filter(
    (transaction) =>
      (transaction.type === "KREDIT" || transaction.type === "DEBET") &&
      transaction.receiptImageUrls.length > 0,
  );

  const itemRows: TransactionItem[] =
    withReceipts.length > 0
      ? await db
          .select()
          .from(transactionItems)
          .where(
            inArray(
              transactionItems.transactionId,
              withReceipts.map((transaction) => transaction.id),
            ),
          )
      : [];

  const itemsByTransaction = new Map<string, TransactionItem[]>();
  for (const item of itemRows) {
    const list = itemsByTransaction.get(item.transactionId) ?? [];
    list.push(item);
    itemsByTransaction.set(item.transactionId, list);
  }

  const zip = new JSZip();
  const usedNames = new Set<string>();

  for (const transaction of withReceipts) {
    const description =
      itemsByTransaction.get(transaction.id)?.[0]?.description ?? `Transaksi ${transaction.type}`;
    const base =
      transaction.type === "KREDIT"
        ? transaction.receiptCode
          ? sanitizeFileName(transaction.receiptCode)
          : `KREDIT_${shortId(transaction.id)}`
        : `DEBET_${sanitizeFileName(description)}`;
    const folder = transaction.type === "KREDIT" ? KREDIT_FOLDER : DEBET_FOLDER;

    for (const [index, url] of transaction.receiptImageUrls.entries()) {
      const bytes = await readReceiptBytes(url);
      const fileName = uniqueName(
        usedNames,
        `${folder}/${base}_${transaction.transactionDate}_${index + 1}.jpg`,
      );
      zip.file(fileName, bytes);
    }
  }

  const buffer = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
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
    fileName: `ARSIP_BUKTI_LPJ_PARTISI_2026_${datePart}.zip`,
  };
}
