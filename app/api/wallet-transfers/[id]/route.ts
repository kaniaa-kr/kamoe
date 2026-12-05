import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth/guard";
import { getDb } from "@/lib/db";
import { WalletTransferError, softDeleteWalletTransfer } from "@/lib/wallets/transfers";

type RouteContext = { params: Promise<{ id: string }> };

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

export async function DELETE(request: Request, context: RouteContext): Promise<NextResponse> {
  const session = await requireSession(request);
  if (!session) return unauthorizedResponse();

  const { id } = await context.params;

  try {
    const result = await softDeleteWalletTransfer(getDb(), id);
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    if (error instanceof WalletTransferError) return errorResponse(error);
    console.error("Pembatalan pindah saldo gagal:", error);
    return NextResponse.json(
      {
        ok: false,
        error: "WALLET_TRANSFER_DELETE_FAILED",
        message: "Pembatalan pindah saldo gagal karena kesalahan server. Silakan coba lagi.",
      },
      { status: 500 },
    );
  }
}
