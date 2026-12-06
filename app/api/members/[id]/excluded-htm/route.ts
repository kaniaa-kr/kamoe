import { NextResponse } from "next/server";
import { z } from "zod";
import { requireSession } from "@/lib/auth/guard";
import { getDb } from "@/lib/db";
import { MemberError } from "@/lib/members/errors";
import { setHtmExclusion } from "@/lib/members/excluded";
import {
  excludedHtmRequestSchema,
  readMemberActionBody,
  zodDetails,
  type ExcludedHtmRequest,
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
      message: "Data penanda tidak wajib HTM tidak valid.",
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

  let parsed: ExcludedHtmRequest;
  try {
    const body = await readMemberActionBody(request);
    parsed = excludedHtmRequestSchema.parse(body.data);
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
    const member = await setHtmExclusion(getDb(), {
      memberId: id,
      excluded: parsed.excluded,
    });

    return NextResponse.json({
      ok: true,
      member,
      action: parsed.excluded ? "SET_EXCLUDED_HTM" : "UNSET_EXCLUDED_HTM",
    });
  } catch (error) {
    if (error instanceof MemberError) return memberErrorResponse(error);
    console.error("Penanda tidak wajib HTM gagal:", error);
    return NextResponse.json(
      {
        ok: false,
        error: "EXCLUDED_HTM_FAILED",
        message: "Penanda tidak wajib HTM gagal karena kesalahan server. Silakan coba lagi.",
      },
      { status: 500 },
    );
  }
}
