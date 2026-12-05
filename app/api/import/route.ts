import { NextResponse } from "next/server";
import { getDb } from "../../../lib/db";
import { requireSession } from "../../../lib/auth/guard";
import { ImportError } from "../../../lib/import/errors";
import { previewImport, runImport } from "../../../lib/import/apply-import";

type ImportMode = "preview" | "confirm";

function parseMode(value: FormDataEntryValue | null): ImportMode {
  return value === "preview" ? "preview" : "confirm";
}

function parseAmount(value: FormDataEntryValue | null, field: string): number | undefined {
  if (value === null || value === "") return undefined;
  const text = typeof value === "string" ? value.trim() : String(value);
  if (!/^-?\d+$/.test(text)) {
    throw new ImportError(400, "INVALID_ALLOCATION", `${field} harus berupa bilangan bulat.`);
  }
  return Number.parseInt(text, 10);
}

function errorResponse(error: ImportError): NextResponse {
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
  if (!session) {
    return NextResponse.json(
      { ok: false, error: "UNAUTHORIZED", message: "Sesi tidak valid atau sudah kedaluwarsa." },
      { status: 401 },
    );
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json(
      {
        ok: false,
        error: "INVALID_FORM_DATA",
        message: "Body permintaan harus berupa multipart/form-data yang valid.",
      },
      { status: 400 },
    );
  }

  const file = form.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json(
      {
        ok: false,
        error: "FILE_REQUIRED",
        message: "Berkas .xlsx wajib diunggah pada field 'file'.",
      },
      { status: 400 },
    );
  }
  if (!file.name.toLowerCase().endsWith(".xlsx")) {
    return NextResponse.json(
      { ok: false, error: "INVALID_FILE", message: "Berkas harus berekstensi .xlsx." },
      { status: 400 },
    );
  }

  const mode = parseMode(form.get("mode"));
  const buffer = Buffer.from(await file.arrayBuffer());
  const db = getDb();

  try {
    if (mode === "preview") {
      const preview = await previewImport(db, buffer);
      return NextResponse.json({ ok: true, preview });
    }

    const initialBalanceMuni = parseAmount(
      form.get("initial_balance_muni"),
      "initial_balance_muni",
    );
    const initialBalanceMuniDana =
      parseAmount(form.get("initial_balance_muni_dana"), "initial_balance_muni_dana") ?? 0;
    const initialBalanceRiri = parseAmount(
      form.get("initial_balance_riri"),
      "initial_balance_riri",
    );
    if (initialBalanceMuni === undefined || initialBalanceRiri === undefined) {
      throw new ImportError(
        400,
        "INVALID_ALLOCATION",
        "initial_balance_muni dan initial_balance_riri wajib diisi untuk konfirmasi impor.",
      );
    }

    const summary = await runImport({
      db,
      buffer,
      fileName: file.name,
      initialBalanceMuni,
      initialBalanceMuniDana,
      initialBalanceRiri,
    });
    return NextResponse.json({ ok: true, summary });
  } catch (error) {
    if (error instanceof ImportError) {
      return errorResponse(error);
    }
    console.error("Impor gagal:", error);
    return NextResponse.json(
      {
        ok: false,
        error: "IMPORT_FAILED",
        message: "Impor gagal karena kesalahan server. Silakan coba lagi.",
      },
      { status: 500 },
    );
  }
}
