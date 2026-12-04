import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth/guard";
import { getDb } from "@/lib/db";
import { ExportError } from "@/lib/export/errors";
import { buildReceiptsZip } from "@/lib/export/receipts-zip";

export async function GET(request: Request): Promise<NextResponse> {
  const session = await requireSession(request);
  if (!session) {
    return NextResponse.json(
      { ok: false, error: "UNAUTHORIZED", message: "Sesi tidak valid atau sudah kedaluwarsa." },
      { status: 401 },
    );
  }

  try {
    const { buffer, fileName } = await buildReceiptsZip(getDb());
    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "content-type": "application/zip",
        "content-disposition": `attachment; filename="${fileName}"`,
        "cache-control": "no-store",
      },
    });
  } catch (error) {
    if (error instanceof ExportError) {
      return NextResponse.json(
        { ok: false, error: error.code, message: error.message },
        { status: error.status },
      );
    }
    console.error("Ekspor arsip bukti gagal:", error);
    return NextResponse.json(
      {
        ok: false,
        error: "RECEIPTS_EXPORT_FAILED",
        message: "Ekspor arsip bukti gagal karena kesalahan server. Silakan coba lagi.",
      },
      { status: 500 },
    );
  }
}
