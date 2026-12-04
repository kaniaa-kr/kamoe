import { NextResponse } from "next/server";
import { z } from "zod";
import { requireSession } from "@/lib/auth/guard";
import { getDb } from "@/lib/db";
import { TransactionError } from "@/lib/transactions/errors";
import {
  readTransactionBody,
  updateTransactionSchema,
  zodDetails,
} from "@/lib/transactions/request";
import { softDeleteTransaction, updateTransaction } from "@/lib/transactions/service";
import { attachReceiptUploads } from "@/lib/transactions/uploads";

type RouteContext = { params: Promise<{ id: string }> };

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

export async function PATCH(request: Request, context: RouteContext): Promise<NextResponse> {
  const session = await requireSession(request);
  if (!session) return unauthorizedResponse();

  const { id } = await context.params;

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

  let parsed: z.infer<typeof updateTransactionSchema>;
  try {
    parsed = updateTransactionSchema.parse(data);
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
    const result = await updateTransaction(getDb(), id, parsed);
    const uploaded = await attachReceiptUploads(getDb(), result.transaction, files);

    return NextResponse.json({
      ok: true,
      transaction: uploaded.transaction,
      items: result.items,
      ...(uploaded.warning ? { uploadWarning: uploaded.warning } : {}),
    });
  } catch (error) {
    if (error instanceof TransactionError) return errorResponse(error);
    console.error("Pembaruan transaksi gagal:", error);
    return NextResponse.json(
      {
        ok: false,
        error: "TRANSACTION_UPDATE_FAILED",
        message: "Transaksi gagal diperbarui karena kesalahan server. Silakan coba lagi.",
      },
      { status: 500 },
    );
  }
}

export async function DELETE(request: Request, context: RouteContext): Promise<NextResponse> {
  const session = await requireSession(request);
  if (!session) return unauthorizedResponse();

  const { id } = await context.params;

  try {
    const transaction = await softDeleteTransaction(getDb(), id);
    return NextResponse.json({ ok: true, transaction });
  } catch (error) {
    if (error instanceof TransactionError) return errorResponse(error);
    console.error("Penghapusan transaksi gagal:", error);
    return NextResponse.json(
      {
        ok: false,
        error: "TRANSACTION_DELETE_FAILED",
        message: "Transaksi gagal dihapus karena kesalahan server. Silakan coba lagi.",
      },
      { status: 500 },
    );
  }
}
