import { connection } from "next/server";
import { PageHeader } from "@/components/page-header";
import { getDashboardData } from "@/lib/dashboard/queries";
import { getDb } from "@/lib/db";
import { OpnameClient } from "./opname-client";
import { HelpDrawer } from "@/components/help-drawer";

export const instant = false;

export const metadata = {
  title: "Cek Kas",
};

export default async function OpnamePage() {
  await connection();
  const data = await getDashboardData(getDb());

  return (
    <div>
      <PageHeader
        title="Cek kas"
        description="Cocokkan uang yang ada dengan saldo menurut aplikasi untuk setiap kantong."
        help={
          <HelpDrawer
            title="Cara pakai Cek kas"
            steps={[
              "Hitung uang tunai yang ada di tangan untuk tiap pemegang kas, lalu isi di kartunya masing-masing.",
              "Isi saldo rekening atau DANA jika ada, sesuai aplikasi di ponsel.",
              "Jika ada selisih, sistem menampilkan Lebih atau Kurang. Isi alasannya agar tercatat jelas.",
              "Tekan Simpan hasil cek kas untuk mencatat. Selisih yang disimpan akan muncul sebagai penyesuaian di riwayat.",
            ]}
          />
        }
      />

      <OpnameClient
        wallets={data.wallets.map((wallet) => ({
          id: wallet.id,
          holderName: wallet.holderName,
          channel: wallet.channel,
          balance: wallet.balance,
        }))}
      />
    </div>
  );
}
