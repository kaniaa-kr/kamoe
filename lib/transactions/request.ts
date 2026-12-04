import { z } from "zod";
import { WALLET_HOLDERS } from "../constants";
import { isIsoDate } from "../dates";

export type TransactionRequestBody = {
  data: unknown;
  files: File[];
};

function parseJsonString(value: FormDataEntryValue | null): unknown {
  if (typeof value !== "string") {
    throw new Error("Field 'data' harus berisi JSON string.");
  }
  return JSON.parse(value);
}

export async function readTransactionBody(request: Request): Promise<TransactionRequestBody> {
  const contentType = request.headers.get("content-type") ?? "";

  if (contentType.includes("multipart/form-data")) {
    const form = await request.formData();
    const data = parseJsonString(form.get("data"));
    const files: File[] = [];

    for (const [key, value] of form.entries()) {
      if (typeof value === "string") continue;
      const file = value as unknown as File;
      if (file.size > 0 && (key === "receipts" || key === "receipt" || key === "file")) {
        files.push(file);
      }
    }

    return { data, files };
  }

  return { data: (await request.json()) as unknown, files: [] };
}

function optionalNumber(value: unknown): unknown {
  if (value === undefined || value === null || value === "") return undefined;
  if (typeof value === "string") return Number(value);
  return value;
}

function optionalBoolean(value: unknown): unknown {
  if (typeof value === "string") {
    return ["true", "1", "on", "yes", "ya"].includes(value.trim().toLowerCase());
  }
  return value;
}

function upperCase(value: unknown): unknown {
  return typeof value === "string" ? value.trim().toUpperCase() : value;
}

function parseReceiptUrls(value: unknown): unknown {
  if (typeof value !== "string") return value;
  const trimmed = value.trim();
  if (!trimmed) return [];
  try {
    return JSON.parse(trimmed);
  } catch {
    return value;
  }
}

const isoDate = z
  .string()
  .refine((value) => isIsoDate(value), "Tanggal harus berformat YYYY-MM-DD dan valid.");

const itemSchema = z.object({
  description: z.string().trim().min(1, "Deskripsi item wajib diisi.").max(500),
  qty: z.preprocess(optionalNumber, z.number().positive("Qty harus lebih besar dari 0.")),
  unit: z.string().trim().min(1).max(50).optional().default("Buah"),
  unitPrice: z.preprocess(
    optionalNumber,
    z.number().int("Harga satuan harus bilangan bulat Rupiah."),
  ),
  budgetItemId: z.string().uuid().nullish(),
});

const baseTransactionSchema = z.object({
  type: z.preprocess(upperCase, z.enum(["DEBET", "KREDIT"])),
  transactionDate: isoDate,
  division: z.string().trim().max(80).optional(),
  walletId: z.string().uuid().optional(),
  walletHolder: z.enum(WALLET_HOLDERS).optional(),
  memberId: z.string().uuid().nullish(),
  paymentType: z
    .preprocess(upperCase, z.enum(["HTM", "RABES_1", "RABES_2", "RATEK", "LAINNYA"]).nullish())
    .optional(),
  notes: z.string().trim().max(1000).nullish(),
  receiptImageUrls: z.preprocess(
    parseReceiptUrls,
    z.array(z.string().url()).max(20).optional().default([]),
  ),
  manualReceiptCode: z.preprocess(optionalBoolean, z.boolean().optional().default(false)),
  receiptCode: z.string().trim().max(120).nullish(),
  items: z.array(itemSchema).min(1, "Minimal satu baris item.").max(50),
});

function refineTransaction(
  value: z.infer<typeof baseTransactionSchema>,
  ctx: z.RefinementCtx,
): void {
  if (!value.walletId && !value.walletHolder) {
    ctx.addIssue({
      code: "custom",
      path: ["walletId"],
      message: "Pilih dompet Muni atau Riri.",
    });
  }
  if (value.type === "KREDIT" && !value.division) {
    ctx.addIssue({
      code: "custom",
      path: ["division"],
      message: "Bidang wajib dipilih untuk transaksi KREDIT.",
    });
  }
  if (value.type === "KREDIT" && value.manualReceiptCode && !value.receiptCode?.trim()) {
    ctx.addIssue({
      code: "custom",
      path: ["receiptCode"],
      message: "Nomor nota manual wajib diisi.",
    });
  }
  value.items.forEach((item, index) => {
    if (item.unitPrice < 0) {
      ctx.addIssue({
        code: "custom",
        path: ["items", index, "unitPrice"],
        message: "Harga satuan tidak boleh negatif untuk DEBET/KREDIT.",
      });
    }
  });
}

export const createTransactionSchema = baseTransactionSchema.superRefine(refineTransaction);

export const updateTransactionSchema = baseTransactionSchema
  .extend({ updatedAt: z.string().min(1, "updated_at wajib disertakan.") })
  .superRefine(refineTransaction);

export type CreateTransactionPayload = z.infer<typeof createTransactionSchema>;
export type UpdateTransactionPayload = z.infer<typeof updateTransactionSchema>;

export function zodDetails(error: z.ZodError): { path: string; message: string }[] {
  return error.issues.map((issue) => ({
    path: issue.path.join("."),
    message: issue.message,
  }));
}
