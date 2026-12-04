import { APP_NAME, APP_TAGLINE } from "@/lib/constants";
import { LogoutButton } from "../logout-button";
import { ImportClient } from "./import-client";

export const metadata = {
  title: "Impor Excel",
};

export default function ImportPage() {
  return (
    <main className="flex flex-1 flex-col">
      <header className="border-b border-zinc-200 bg-white">
        <div className="mx-auto flex w-full max-w-3xl items-center justify-between gap-4 px-5 py-4">
          <div>
            <p className="text-lg font-semibold tracking-tight text-zinc-950">{APP_NAME}</p>
            <p className="text-xs text-zinc-500">{APP_TAGLINE}</p>
          </div>
          <LogoutButton />
        </div>
      </header>

      <div className="mx-auto w-full max-w-3xl flex-1 px-5 py-8 sm:py-12">
        <div className="mb-8">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-emerald-700">
            Fase 1 · Migrasi data
          </p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight text-zinc-950 sm:text-3xl">
            Impor pembukuan PARTISI 2026
          </h1>
          <p className="mt-2 max-w-xl text-sm leading-6 text-zinc-500">
            Unggah berkas <span className="font-medium text-zinc-700">.xlsx</span> asli, periksa
            ringkasan hasil pembacaan, lalu tentukan alokasi saldo awal ke dompet Muni dan Riri
            sebelum menyimpan.
          </p>
        </div>

        <ImportClient />
      </div>
    </main>
  );
}
