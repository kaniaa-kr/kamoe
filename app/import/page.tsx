import { connection } from "next/server";
import { PageHeader } from "@/components/page-header";
import { getDb } from "@/lib/db";
import { getImportStatus } from "@/lib/import/status";
import { ImportClient } from "./import-client";
import { HelpDrawer } from "@/components/help-drawer";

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
        help={
          <HelpDrawer
            title="Cara pakai Impor data"
            steps={[
              "Pilih file Excel PEMBUKUAN PARTISI 2026 yang asli, lalu tekan Periksa file.",
              "Periksa ringkasan: jumlah panitia, peserta, bidang, dan total anggaran harus sesuai.",
              "Bagi saldo awal Rp2.051.400 ke Muni (Tunai), Muni (DANA), dan Riri. Tombol simpan aktif jika totalnya pas.",
              "Impor ulang tidak bisa dilakukan jika ada transaksi yang sudah dicatat manual pada data impor. Daftar transaksi itu akan ditampilkan untuk diperiksa.",
            ]}
          />
        }
      />

      <ImportClient initialStatus={status} />
    </div>
  );
}
