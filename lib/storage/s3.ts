import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { sanitizeFileName } from "../export/sanitize";

export class StorageError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "StorageError";
  }
}

type StorageConfig = {
  bucket: string;
  accessKey: string;
  secretKey: string;
  region: string;
  endpoint: string;
};

let cachedClient: S3Client | undefined;
let cachedSignature = "";

function getStorageConfig(): StorageConfig {
  const bucket = process.env.S3_BUCKET;
  const accessKey = process.env.S3_ACCESS_KEY;
  const secretKey = process.env.S3_SECRET_KEY;
  const region = process.env.S3_REGION;
  const endpoint = process.env.S3_ENDPOINT;

  const missing = [
    ["S3_BUCKET", bucket],
    ["S3_ACCESS_KEY", accessKey],
    ["S3_SECRET_KEY", secretKey],
    ["S3_REGION", region],
    ["S3_ENDPOINT", endpoint],
  ]
    .filter(([, value]) => !value)
    .map(([key]) => key);

  if (missing.length > 0) {
    throw new StorageError(
      500,
      "STORAGE_NOT_CONFIGURED",
      `Konfigurasi penyimpanan belum lengkap: ${missing.join(", ")}.`,
    );
  }

  return {
    bucket: bucket as string,
    accessKey: accessKey as string,
    secretKey: secretKey as string,
    region: region as string,
    endpoint: (endpoint as string).replace(/\/$/, ""),
  };
}

function getS3Client(config: StorageConfig): S3Client {
  const signature = `${config.endpoint}|${config.region}|${config.accessKey}`;
  if (!cachedClient || cachedSignature !== signature) {
    cachedClient = new S3Client({
      region: config.region,
      endpoint: config.endpoint,
      forcePathStyle: true,
      credentials: {
        accessKeyId: config.accessKey,
        secretAccessKey: config.secretKey,
      },
    });
    cachedSignature = signature;
  }
  return cachedClient;
}

export type ReceiptObjectKeyInput = {
  activePhaseCode: string;
  type: "DEBET" | "KREDIT" | "ADJUSTMENT";
  transactionId: string;
  receiptCode?: string | null;
  timestamp?: number;
  index?: number;
  extension?: string;
};

export function buildReceiptObjectKey(input: ReceiptObjectKeyInput): string {
  const timestamp = input.timestamp ?? Date.now();
  const index = input.index ?? 0;
  const extension = (input.extension ?? "jpg").replace(/^\./, "");

  if (input.type === "KREDIT" && input.receiptCode) {
    const sanitized = sanitizeFileName(input.receiptCode);
    return `receipts/phase-${input.activePhaseCode}/KREDIT/${sanitized}_${timestamp}_${index}.${extension}`;
  }

  return `receipts/phase-${input.activePhaseCode}/${input.type}/${input.transactionId}_${timestamp}_${index}.${extension}`;
}

export type UploadS3ObjectInput = {
  key: string;
  body: Uint8Array;
  contentType: string;
};

export async function uploadS3Object(input: UploadS3ObjectInput): Promise<string> {
  const config = getStorageConfig();
  const client = getS3Client(config);

  try {
    await client.send(
      new PutObjectCommand({
        Bucket: config.bucket,
        Key: input.key,
        Body: input.body,
        ContentType: input.contentType,
      }),
    );
  } catch (error) {
    throw new StorageError(
      502,
      "STORAGE_UPLOAD_FAILED",
      `Unggah bukti ke penyimpanan gagal: ${(error as Error).message}`,
    );
  }

  return `${config.endpoint}/${config.bucket}/${input.key
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/")}`;
}
