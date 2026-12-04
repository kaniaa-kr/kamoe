import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireSession } from "@/lib/auth/guard";
import { getDb } from "@/lib/db";
import { getAppSettings } from "@/lib/db/settings";
import { auditLogs, transactions } from "@/lib/db/schema";
import { todayInJakarta } from "@/lib/dates";
import { MemberError } from "@/lib/members/errors";
import { confirmPendingHtm, recordHtmPayment, resetPendingHtm } from "@/lib/members/htm";
import {
  htmRequestSchema,
  readMemberActionBody,
  zodDetails,
  type HtmRequest,
} from "@/lib/members/request";
import { StorageError } from "@/lib/storage/s3";
import { uploadReceiptFiles } from "@/lib/storage/receipts";

type RouteContext = { params: Promise<{ id: string }> };

function unauthorizedResponse() {
  return NextResponse.json(
    { ok: false, error: "UNAUTHORIZED", message: "Sesi tidak valid atau sudah kedaluwarsa." },
    { status: 401 },
  );
}

function invalidBodyResponse(error: z.ZodError) {
  return NextResponse.json(
    {
      ok: false,
      error: "INVALID_PAYLOAD",
      message: "Data pembayaran HTM tidak valid.",
      issues: zodDetails(error),
    },
    { status: 400 },
  );
}

function memberErrorResponse(error: MemberError) {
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

async function persistReceiptUpload(
  parsed: HtmRequest,
  file: File,
  transactionId: string,
  existingUrls: string[],
) {
  const db = getDb();
  const settings = await getAppSettings(db);
  const uploadedUrls = await uploadReceiptFiles({
    files: [file],
    transactionId,
    activePhaseCode: settings.activePhaseCode,
    type: "DEBET",
  });
  const receiptImageUrls = [...existingUrls, ...uploadedUrls];

  const [updated] = await db
    .update(transactions)
    .set({ receiptImageUrls, updatedAt: new Date() })
    .where(eq(transactions.id, transactionId))
    .returning();

  await db.insert(auditLogs).values({
    actor: "BENDAHARA",
    source: "MANUAL",
    entityType: "TRANSACTION",
    entityId: transactionId,
    action: "UPDATE",
    payload: {
      action: "UPLOAD_HTM_RECEIPT",
      receiptImageUrls,
      paymentMethod: parsed.paymentMethod,
    },
  });

  return updated;
}

export async function POST(request: Request, context: RouteContext): Promise<NextResponse> {
  const session = await requireSession(request);
  if (!session) return unauthorizedResponse();

  const { id } = await context.params;

  let parsed: HtmRequest;
  let file: File | null;
  try {
    const body = await readMemberActionBody(request);
    parsed = htmRequestSchema.parse(body.data);
    file = body.file;
  } catch (error) {
    if (error instanceof z.ZodError) return invalidBodyResponse(error);
    return NextResponse.json(
      {
        ok: false,
        error: "INVALID_BODY",
        message: "Body permintaan harus berupa JSON atau multipart/form-data yang valid.",
      },
      { status: 400 },
    );
  }

  const db = getDb();
  const transactionDate = parsed.transactionDate ?? todayInJakarta();

  try {
    if (parsed.action === "RESET") {
      const member = await resetPendingHtm(db, {
        memberId: id,
        reason: parsed.reason ?? "",
      });
      return NextResponse.json({ ok: true, member, transaction: null });
    }

    const result =
      parsed.action === "CONFIRM"
        ? await confirmPendingHtm(db, {
            memberId: id,
            walletId: parsed.walletId,
            walletHolder: parsed.walletHolder,
            paymentMethod: parsed.paymentMethod,
            transactionDate,
            receiptImageUrls: parsed.receiptImageUrls,
            notes: parsed.notes,
          })
        : await recordHtmPayment(db, {
            memberId: id,
            mode: parsed.mode,
            amount: parsed.amount,
            walletId: parsed.walletId,
            walletHolder: parsed.walletHolder,
            paymentMethod: parsed.paymentMethod,
            transactionDate,
            receiptImageUrls: parsed.receiptImageUrls,
            notes: parsed.notes,
          });

    let transaction = result.transaction;
    let uploadWarning: string | undefined;

    if (file) {
      try {
        transaction = await persistReceiptUpload(
          parsed,
          file,
          transaction.id,
          transaction.receiptImageUrls,
        );
      } catch (error) {
        uploadWarning =
          error instanceof StorageError
            ? `${error.message} Transaksi tetap tersimpan tanpa bukti; unggah ulang lewat edit.`
            : "Unggah bukti gagal. Transaksi tetap tersimpan tanpa bukti; unggah ulang lewat edit.";
        console.error("Unggah bukti HTM gagal:", error);
      }
    }

    return NextResponse.json({
      ok: true,
      member: result.member,
      transaction,
      ...(uploadWarning ? { uploadWarning } : {}),
    });
  } catch (error) {
    if (error instanceof MemberError) return memberErrorResponse(error);
    console.error("Pembayaran HTM gagal:", error);
    return NextResponse.json(
      {
        ok: false,
        error: "HTM_PAYMENT_FAILED",
        message: "Pembayaran HTM gagal karena kesalahan server. Silakan coba lagi.",
      },
      { status: 500 },
    );
  }
}
