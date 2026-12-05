import { connection } from "next/server";
import { PageHeader } from "@/components/page-header";
import { getDb } from "@/lib/db";
import { getImportStatus } from "@/lib/import/status";
import { ImportClient } from "./import-client";

export const instant = false;

export const metadata = {
  title: "Impor Data",
};

export default async function ImportPage() {
  await connection();
  const db = getDb();
  const status = await getImportStatus(db);

  return (
    <div>
      <PageHeader
        title="Impor data"
        description="Masukkan pembukuan PARTISI 2026 dari file Excel asli."
      />

      <ImportClient initialStatus={status} />
    </div>
  );
}
