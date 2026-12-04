import { eq } from "drizzle-orm";
import type { Db } from "../db";
import { auditLogs, transactions, type Transaction } from "../db/schema";
import { getAppSettings } from "../db/settings";
import { uploadReceiptFiles } from "../storage/receipts";
import { StorageError } from "../storage/s3";

export type UploadResult = {
  transaction: Transaction;
  warning?: string;
};

/**
 * Alur post-insert safe upload: transaksi sudah tersimpan lebih dulu. Jika
 * unggah gagal, transaksi tetap ada dengan receipt_image_urls lama/[] dan
 * pengguna diminta mengunggah ulang lewat Edit.
 */
export async function attachReceiptUploads(
  db: Db,
  transaction: Transaction,
  files: File[],
): Promise<UploadResult> {
  if (files.length === 0) return { transaction };

  try {
    const settings = await getAppSettings(db);
    const uploadedUrls = await uploadReceiptFiles({
      files,
      transactionId: transaction.id,
      activePhaseCode: settings.activePhaseCode,
      type: transaction.type as "DEBET" | "KREDIT" | "ADJUSTMENT",
      receiptCode: transaction.receiptCode,
    });
    const receiptImageUrls = [...transaction.receiptImageUrls, ...uploadedUrls];

    const [updated] = await db
      .update(transactions)
      .set({ receiptImageUrls, updatedAt: new Date() })
      .where(eq(transactions.id, transaction.id))
      .returning();

    await db.insert(auditLogs).values({
      actor: "BENDAHARA",
      source: "MANUAL",
      entityType: "TRANSACTION",
      entityId: transaction.id,
      action: "UPDATE",
      payload: { action: "UPLOAD_RECEIPT", receiptImageUrls },
    });

    return { transaction: updated };
  } catch (error) {
    const warning =
      error instanceof StorageError
        ? `${error.message} Transaksi tetap tersimpan tanpa bukti; unggah ulang lewat Edit.`
        : "Unggah bukti gagal. Transaksi tetap tersimpan tanpa bukti; unggah ulang lewat Edit.";
    console.error("Unggah bukti transaksi gagal:", error);
    return { transaction, warning };
  }
}
