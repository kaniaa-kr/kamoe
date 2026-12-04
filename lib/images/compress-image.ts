import imageCompression from "browser-image-compression";

export const MAX_RECEIPT_BYTES = 300 * 1024;
const MAX_RECEIPT_MB = 0.28;
const MAX_DIMENSION = 1280;

function renameToJpeg(file: File): File {
  const baseName = file.name.replace(/\.[^.]+$/, "") || "bukti-transfer";
  return new File([file], `${baseName}.jpg`, {
    type: "image/jpeg",
    lastModified: Date.now(),
  });
}

async function compress(
  file: File,
  options: { maxSizeMB: number; initialQuality: number },
): Promise<File> {
  const config = {
    maxSizeMB: options.maxSizeMB,
    maxWidthOrHeight: MAX_DIMENSION,
    useWebWorker: true,
    fileType: "image/jpeg",
    initialQuality: options.initialQuality,
  };

  try {
    return await imageCompression(file, config);
  } catch {
    return imageCompression(file, { ...config, useWebWorker: false });
  }
}

/**
 * Mengompresi bukti transfer di browser menjadi JPEG maksimal 300 KB dan
 * dimensi maksimal 1280px sebelum diunggah ke storage.
 */
export async function compressReceiptImage(file: File): Promise<File> {
  if (!file.type.startsWith("image/")) {
    throw new Error("Bukti transfer harus berupa berkas gambar.");
  }

  let compressed = await compress(file, { maxSizeMB: MAX_RECEIPT_MB, initialQuality: 0.82 });
  if (compressed.size >= MAX_RECEIPT_BYTES) {
    compressed = await compress(compressed, { maxSizeMB: 0.24, initialQuality: 0.62 });
  }
  if (compressed.size >= MAX_RECEIPT_BYTES) {
    throw new Error("Bukti transfer masih melebihi 300 KB setelah dikompresi. Pilih gambar lain.");
  }

  return renameToJpeg(compressed);
}
