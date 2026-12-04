import { buildReceiptObjectKey, StorageError, uploadS3Object } from "./s3";

export const MAX_RECEIPT_BYTES = 300 * 1024;

const MIME_EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

export type UploadReceiptFilesInput = {
  files: File[];
  transactionId: string;
  activePhaseCode: string;
  type?: "DEBET" | "KREDIT" | "ADJUSTMENT";
  receiptCode?: string | null;
};

export async function uploadReceiptFiles(input: UploadReceiptFilesInput): Promise<string[]> {
  const type = input.type ?? "DEBET";
  const timestamp = Date.now();
  const urls: string[] = [];

  for (const [index, file] of input.files.entries()) {
    const extension = MIME_EXTENSIONS[file.type.toLowerCase()];
    if (!extension) {
      throw new StorageError(
        422,
        "INVALID_RECEIPT_TYPE",
        "Bukti harus berupa gambar JPEG, PNG, atau WebP.",
      );
    }
    if (file.size >= MAX_RECEIPT_BYTES) {
      throw new StorageError(
        422,
        "RECEIPT_TOO_LARGE",
        "Ukuran bukti harus di bawah 300 KB setelah dikompresi.",
      );
    }

    const key = buildReceiptObjectKey({
      activePhaseCode: input.activePhaseCode,
      type,
      transactionId: input.transactionId,
      receiptCode: input.receiptCode ?? null,
      timestamp,
      index,
      extension,
    });

    const body = new Uint8Array(await file.arrayBuffer());
    const url = await uploadS3Object({ key, body, contentType: file.type });
    urls.push(url);
  }

  return urls;
}
