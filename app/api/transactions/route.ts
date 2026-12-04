import { desc, eq, inArray } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireSession } from "@/lib/auth/guard";
import { getDb } from "@/lib/db";
import { transactionItems, transactions } from "@/lib/db/schema";
import { TransactionError } from "@/lib/transactions/errors";
import {
  createTransactionSchema,
  readTransactionBody,
  zodDetails,
} from "@/lib/transactions/request";
import { createTransaction } from "@/lib/transactions/service";
import { attachReceiptUploads } from "@/lib/transactions/uploads";

function unauthorizedResponse() {
  return NextResponse.json(
    { ok: false, error: "UNAUTHORIZED", message: "Sesi tidak valid atau sudah kedaluwarsa." },
    { status: 401 },
  );
}

function errorResponse(error: TransactionError) {
  return NextResponse.json(
    {
      ok: false,
      error: error.code,
      message: error.message,
      ...(error.details && typeof error.details === "object" ? error.details : {}),
    },
    { status: error.status },
  );
}

export async function POST(request: Request): Promise<NextResponse> {
  const session = await requireSession(request);
  if (!session) return unauthorizedResponse();

  let data: unknown;
  let files: File[];
  try {
    const body = await readTransactionBody(request);
    data = body.data;
    files = body.files;
  } catch {
    return NextResponse.json(
      {
        ok: false,
        error: "INVALID_BODY",
        message: "Body harus berupa JSON atau multipart/form-data dengan field 'data' berisi JSON.",
      },
      { status: 400 },
    );
  }

  let parsed: z.infer<typeof createTransactionSchema>;
  try {
    parsed = createTransactionSchema.parse(data);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        {
          ok: false,
          error: "INVALID_PAYLOAD",
          message: "Data transaksi tidak valid.",
          issues: zodDetails(error),
        },
        { status: 400 },
      );
    }
    throw error;
  }

  try {
    const result = await createTransaction(getDb(), parsed);
    const uploaded = await attachReceiptUploads(getDb(), result.transaction, files);

    return NextResponse.json({
      ok: true,
      transaction: uploaded.transaction,
      items: result.items,
      receiptAttempts: result.receiptAttempts,
      ...(uploaded.warning ? { uploadWarning: uploaded.warning } : {}),
    });
  } catch (error) {
    if (error instanceof TransactionError) return errorResponse(error);
    console.error("Pembuatan transaksi gagal:", error);
    return NextResponse.json(
      {
        ok: false,
        error: "TRANSACTION_CREATE_FAILED",
        message: "Transaksi gagal disimpan karena kesalahan server. Silakan coba lagi.",
      },
      { status: 500 },
    );
  }
}

export async function GET(request: Request): Promise<NextResponse> {
  const session = await requireSession(request);
  if (!session) return unauthorizedResponse();

  const db = getDb();
  const rows = await db
    .select()
    .from(transactions)
    .where(eq(transactions.isDeleted, false))
    .orderBy(desc(transactions.transactionDate), desc(transactions.createdAt));

  const items =
    rows.length > 0
      ? await db
          .select()
          .from(transactionItems)
          .where(
            inArray(
              transactionItems.transactionId,
              rows.map((row) => row.id),
            ),
          )
      : [];

  return NextResponse.json({
    ok: true,
    transactions: rows.map((transaction) => ({
      ...transaction,
      items: items.filter((item) => item.transactionId === transaction.id),
    })),
  });
}
