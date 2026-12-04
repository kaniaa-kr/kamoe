import { NextResponse } from "next/server";
import { z } from "zod";
import { requireSession } from "@/lib/auth/guard";
import { getDb } from "@/lib/db";
import { todayInJakarta } from "@/lib/dates";
import { MemberError } from "@/lib/members/errors";
import { toggleIuran } from "@/lib/members/iuran";
import {
  iuranRequestSchema,
  readMemberActionBody,
  zodDetails,
  type IuranRequest,
} from "@/lib/members/request";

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
      message: "Data iuran rapat tidak valid.",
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

export async function POST(request: Request, context: RouteContext): Promise<NextResponse> {
  const session = await requireSession(request);
  if (!session) return unauthorizedResponse();

  const { id } = await context.params;

  let parsed: IuranRequest;
  try {
    const body = await readMemberActionBody(request);
    parsed = iuranRequestSchema.parse(body.data);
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

  try {
    const result = await toggleIuran(getDb(), {
      memberId: id,
      paymentType: parsed.paymentType,
      enabled: parsed.enabled,
      walletId: parsed.walletId,
      walletHolder: parsed.walletHolder,
      paymentMethod: parsed.paymentMethod,
      transactionDate: parsed.transactionDate ?? todayInJakarta(),
    });

    return NextResponse.json({
      ok: true,
      member: result.member,
      transaction: result.transaction,
      affectedTransactions: result.affectedTransactions,
    });
  } catch (error) {
    if (error instanceof MemberError) return memberErrorResponse(error);
    console.error("Toggle iuran gagal:", error);
    return NextResponse.json(
      {
        ok: false,
        error: "IURAN_TOGGLE_FAILED",
        message: "Toggle iuran gagal karena kesalahan server. Silakan coba lagi.",
      },
      { status: 500 },
    );
  }
}
