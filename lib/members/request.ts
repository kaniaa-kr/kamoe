import { z } from "zod";
import { WALLET_HOLDERS } from "../constants";
import { isIsoDate } from "../dates";
import { HTM_PAYMENT_METHODS, HTM_PAYMENT_MODES, IURAN_PAYMENT_TYPES } from "./constants";

export type MemberActionBody = {
  data: Record<string, unknown>;
  file: File | null;
};

export async function readMemberActionBody(request: Request): Promise<MemberActionBody> {
  const contentType = request.headers.get("content-type") ?? "";

  if (contentType.includes("multipart/form-data")) {
    const form = await request.formData();
    const data: Record<string, unknown> = {};
    let file: File | null = null;

    for (const [key, value] of form.entries()) {
      if (typeof value !== "string") {
        const entry = value as unknown as File;
        if (entry.size > 0 && (key === "receipt" || key === "file")) {
          file = entry;
        }
        continue;
      }
      data[key] = value;
    }

    return { data, file };
  }

  const json: unknown = await request.json();
  if (!json || typeof json !== "object" || Array.isArray(json)) {
    throw new Error("Body JSON harus berupa objek.");
  }
  return { data: json as Record<string, unknown>, file: null };
}

function optionalInteger(value: unknown): unknown {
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

function normalizePaymentMethod(value: unknown): unknown {
  if (typeof value !== "string") return value;
  const normalized = value.trim().toLowerCase();
  if (normalized === "cash") return "Cash";
  if (normalized === "transfer") return "Transfer";
  return value;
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

const walletFields = {
  walletId: z.string().uuid().optional(),
  walletHolder: z.enum(WALLET_HOLDERS).optional(),
};

const receiptImageUrls = z.preprocess(
  parseReceiptUrls,
  z.array(z.string().url()).max(20).optional().default([]),
);

const htmAction = z.preprocess(
  upperCase,
  z.enum(["PAY", "CONFIRM", "RESET"]).optional().default("PAY"),
);

export const htmRequestSchema = z
  .object({
    action: htmAction,
    mode: z.preprocess(upperCase, z.enum(HTM_PAYMENT_MODES).optional()),
    amount: z.preprocess(optionalInteger, z.number().int().optional()),
    ...walletFields,
    paymentMethod: z.preprocess(
      normalizePaymentMethod,
      z.enum(HTM_PAYMENT_METHODS).optional().default("Cash"),
    ),
    transactionDate: isoDate.optional(),
    receiptImageUrls,
    reason: z.string().trim().optional(),
    notes: z.string().trim().optional(),
  })
  .superRefine((value, ctx) => {
    if (value.action === "RESET") {
      if (!value.reason) {
        ctx.addIssue({
          code: "custom",
          path: ["reason"],
          message: "Alasan reset wajib diisi.",
        });
      }
      return;
    }

    if (!value.walletId && !value.walletHolder) {
      ctx.addIssue({
        code: "custom",
        path: ["walletId"],
        message: "Pilih kantong kas.",
      });
    }

    if (value.action === "PAY" && value.amount === undefined && value.mode !== "PAID") {
      ctx.addIssue({
        code: "custom",
        path: ["amount"],
        message: "Nominal pembayaran HTM wajib diisi.",
      });
    }
  });

export const iuranRequestSchema = z
  .object({
    paymentType: z.preprocess(upperCase, z.enum(IURAN_PAYMENT_TYPES)),
    enabled: z.preprocess(optionalBoolean, z.boolean()),
    ...walletFields,
    paymentMethod: z.preprocess(
      normalizePaymentMethod,
      z.enum(HTM_PAYMENT_METHODS).optional().default("Cash"),
    ),
    transactionDate: isoDate.optional(),
  })
  .superRefine((value, ctx) => {
    if (value.enabled && !value.walletId && !value.walletHolder) {
      ctx.addIssue({
        code: "custom",
        path: ["walletId"],
        message: "Pilih kantong kas untuk mencatat iuran.",
      });
    }
  });

export const excludedHtmRequestSchema = z.object({
  excluded: z.preprocess(optionalBoolean, z.boolean()),
});

export type HtmRequest = z.infer<typeof htmRequestSchema>;
export type IuranRequest = z.infer<typeof iuranRequestSchema>;
export type ExcludedHtmRequest = z.infer<typeof excludedHtmRequestSchema>;

export function zodDetails(error: z.ZodError): { path: string; message: string }[] {
  return error.issues.map((issue) => ({
    path: issue.path.join("."),
    message: issue.message,
  }));
}
