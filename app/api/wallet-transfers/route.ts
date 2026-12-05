import { NextResponse } from "next/server";
import { z } from "zod";
import { requireSession } from "@/lib/auth/guard";
import { getDb } from "@/lib/db";
import { getWalletBalances } from "@/lib/wallets/balance";
import {
  WalletTransferError,
  createWalletTransfer,
  createWalletTransferSchema,
  listWalletTransfers,
  zodTransferDetails,
} from "@/lib/wallets/transfers";

function unauthorizedResponse() {
  return NextResponse.json(
    { ok: false, error: "UNAUTHORIZED", message: "Sesi tidak valid atau sudah kedaluwarsa." },
    { status: 401 },
  );
}

function errorResponse(error: WalletTransferError) {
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

export async function GET(request: Request): Promise<NextResponse> {
  const session = await requireSession(request);
  if (!session) return unauthorizedResponse();

  const db = getDb();
  const [transfers, wallets] = await Promise.all([listWalletTransfers(db), getWalletBalances(db)]);
  return NextResponse.json({ ok: true, transfers, wallets });
}

export async function POST(request: Request): Promise<NextResponse> {
  const session = await requireSession(request);
  if (!session) return unauthorizedResponse();

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      {
        ok: false,
        error: "INVALID_BODY",
        message: "Body permintaan harus berupa JSON yang valid.",
      },
      { status: 400 },
    );
  }

  let parsed: z.infer<typeof createWalletTransferSchema>;
  try {
    parsed = createWalletTransferSchema.parse(rawBody);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        {
          ok: false,
          error: "INVALID_PAYLOAD",
          message: error.issues[0]?.message ?? "Data pindah saldo tidak valid.",
          issues: zodTransferDetails(error),
        },
        { status: 400 },
      );
    }
    throw error;
  }

  try {
    const result = await createWalletTransfer(getDb(), parsed);
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    if (error instanceof WalletTransferError) return errorResponse(error);
    console.error("Pindah saldo gagal:", error);
    return NextResponse.json(
      {
        ok: false,
        error: "WALLET_TRANSFER_FAILED",
        message: "Pindah saldo gagal karena kesalahan server. Silakan coba lagi.",
      },
      { status: 500 },
    );
  }
}
