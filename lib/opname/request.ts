import { z } from "zod";
import { isIsoDate } from "../dates";

function optionalNumber(value: unknown): unknown {
  if (value === undefined || value === null || value === "") return 0;
  if (typeof value === "string") return Number(value);
  return value;
}

const walletSchema = z.object({
  physicalAmount: z.preprocess(
    optionalNumber,
    z.number().int("Saldo fisik harus bilangan bulat Rupiah.").min(0),
  ),
  bankAmount: z.preprocess(
    optionalNumber,
    z.number().int("Saldo rekening harus bilangan bulat Rupiah.").min(0),
  ),
  notes: z.string().trim().max(1000).optional(),
});

const isoDate = z
  .string()
  .refine((value) => isIsoDate(value), "Tanggal harus berformat YYYY-MM-DD dan valid.");

export const opnameRequestSchema = z.object({
  transactionDate: isoDate.optional(),
  reason: z.string().trim().max(1000).optional(),
  wallets: z.object({
    "Muni (Tunai)": walletSchema,
    "Muni (DANA)": walletSchema,
    Riri: walletSchema,
  }),
});

export type OpnameRequest = z.infer<typeof opnameRequestSchema>;

export function zodDetails(error: z.ZodError): { path: string; message: string }[] {
  return error.issues.map((issue) => ({
    path: issue.path.join("."),
    message: issue.message,
  }));
}
