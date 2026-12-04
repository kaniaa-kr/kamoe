import { NextResponse } from "next/server";
import { z } from "zod";
import { requireSession } from "@/lib/auth/guard";
import { getDb } from "@/lib/db";
import { OpnameError } from "@/lib/opname/errors";
import { opnameRequestSchema, zodDetails } from "@/lib/opname/request";
import { runOpname } from "@/lib/opname/service";

function unauthorizedResponse() {
  return NextResponse.json(
    { ok: false, error: "UNAUTHORIZED", message: "Sesi tidak valid atau sudah kedaluwarsa." },
    { status: 401 },
  );
}

function errorResponse(error: OpnameError) {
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

  let parsed: z.infer<typeof opnameRequestSchema>;
  try {
    parsed = opnameRequestSchema.parse(await request.json());
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        {
          ok: false,
          error: "INVALID_PAYLOAD",
          message: "Data opname tidak valid.",
          issues: zodDetails(error),
        },
        { status: 400 },
      );
    }
    return NextResponse.json(
      {
        ok: false,
        error: "INVALID_BODY",
        message: "Body permintaan harus berupa JSON yang valid.",
      },
      { status: 400 },
    );
  }

  try {
    const result = await runOpname(getDb(), parsed);
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    if (error instanceof OpnameError) return errorResponse(error);
    console.error("Opname kas gagal:", error);
    return NextResponse.json(
      {
        ok: false,
        error: "OPNAME_FAILED",
        message: "Opname kas gagal karena kesalahan server. Silakan coba lagi.",
      },
      { status: 500 },
    );
  }
}
