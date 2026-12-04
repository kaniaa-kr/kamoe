import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth/guard";
import { getDb } from "@/lib/db";
import { buildLpjWorkbook } from "@/lib/export/lpj";

export async function GET(request: Request): Promise<NextResponse> {
  const session = await requireSession(request);
  if (!session) {
    return NextResponse.json(
      { ok: false, error: "UNAUTHORIZED", message: "Sesi tidak valid atau sudah kedaluwarsa." },
      { status: 401 },
    );
  }

  try {
    const { buffer, fileName } = await buildLpjWorkbook(getDb());
    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "content-disposition": `attachment; filename="${fileName}"`,
        "cache-control": "no-store",
      },
    });
  } catch (error) {
    console.error("Ekspor LPJ gagal:", error);
    return NextResponse.json(
      {
        ok: false,
        error: "LPJ_EXPORT_FAILED",
        message: "Ekspor LPJ gagal karena kesalahan server. Silakan coba lagi.",
      },
      { status: 500 },
    );
  }
}
