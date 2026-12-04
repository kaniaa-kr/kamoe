"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, type ChangeEvent } from "react";

type Preview = {
  members: { panitia: number; peserta: number };
  budgetItems: { count: number; totalBudget: number; divisions: string[] };
  transactions: {
    debetCount: number;
    debetTotal: number;
    kreditHeaderCount: number;
    kreditItemCount: number;
    kreditTotal: number;
  };
  initialBalance: number;
  duplicateReceiptCodes: number;
};

type Summary = Preview & {
  importBatchId: string;
  wallets: {
    muniInitialBalance: number;
    ririInitialBalance: number;
    totalInitialBalance: number;
  };
  kasRiil: number;
};

type DuplicateDetail = { code: string; rows: number[] };
type ConflictDetail = {
  id: string;
  receiptCode?: string | null;
  transactionDate?: string;
  totalAmount?: number;
};

type ApiError = {
  error?: string;
  message?: string;
  duplicates?: DuplicateDetail[];
  conflicts?: ConflictDetail[];
};

const rupiah = new Intl.NumberFormat("id-ID", {
  style: "currency",
  currency: "IDR",
  maximumFractionDigits: 0,
});

function formatRupiah(value: number): string {
  return rupiah.format(value).replace(/\u00a0/g, " ");
}

function toAmount(value: string): number {
  return Number.parseInt(value, 10);
}

export function ImportClient() {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [pending, setPending] = useState<"preview" | "confirm" | null>(null);
  const [muni, setMuni] = useState("");
  const [riri, setRiri] = useState("");

  const allocation = useMemo(() => {
    const muniValue = toAmount(muni);
    const ririValue = toAmount(riri);
    const valid =
      Number.isInteger(muniValue) &&
      Number.isInteger(ririValue) &&
      muniValue >= 0 &&
      ririValue >= 0;
    const total = valid ? muniValue + ririValue : 0;
    return {
      muni: valid ? muniValue : 0,
      riri: valid ? ririValue : 0,
      total,
      valid,
      matches: preview ? valid && total === preview.initialBalance : false,
      remaining: preview ? preview.initialBalance - total : 0,
    };
  }, [muni, riri, preview]);

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const selected = event.target.files?.[0] ?? null;
    setFile(selected);
    setPreview(null);
    setSummary(null);
    setError(null);
  }

  async function send(mode: "preview" | "confirm", form: FormData) {
    form.set("mode", mode);
    return fetch("/api/import", { method: "POST", body: form });
  }

  async function handlePreview() {
    if (!file || pending) return;
    setPending("preview");
    setError(null);
    setSummary(null);

    try {
      const form = new FormData();
      form.set("file", file);
      const response = await send("preview", form);

      if (response.status === 401) {
        router.replace("/login?next=/import");
        return;
      }

      const body = (await response.json().catch(() => ({}))) as ApiError & {
        preview?: Preview;
      };
      if (!response.ok || !body.preview) {
        setError(body);
        setPreview(null);
        return;
      }

      setPreview(body.preview);
      setMuni(String(body.preview.initialBalance));
      setRiri("0");
    } catch {
      setError({
        message: "Tidak dapat membaca berkas. Periksa koneksi lalu coba lagi.",
      });
    } finally {
      setPending(null);
    }
  }

  async function handleConfirm() {
    if (!file || !preview || pending || !allocation.matches) return;
    setPending("confirm");
    setError(null);

    try {
      const form = new FormData();
      form.set("file", file);
      form.set("initial_balance_muni", String(allocation.muni));
      form.set("initial_balance_riri", String(allocation.riri));
      const response = await send("confirm", form);

      if (response.status === 401) {
        router.replace("/login?next=/import");
        return;
      }

      const body = (await response.json().catch(() => ({}))) as ApiError & {
        summary?: Summary;
      };
      if (!response.ok || !body.summary) {
        setError(body);
        return;
      }

      setSummary(body.summary);
      setPreview(null);
      setFile(null);
    } catch {
      setError({
        message: "Impor gagal karena koneksi terputus. Data belum tentu tersimpan.",
      });
    } finally {
      setPending(null);
    }
  }

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm sm:p-6">
        <StepHeading step="1" title="Pilih berkas Excel" />
        <p className="mt-1 text-sm leading-6 text-zinc-500">
          Gunakan berkas asli{" "}
          <span className="font-medium text-zinc-700">PEMBUKUAN PARTISI 2026 .xlsx</span>. Berkas
          tidak diubah oleh sistem.
        </p>

        <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center">
          <label className="flex-1 cursor-pointer rounded-xl border border-dashed border-zinc-300 bg-zinc-50 px-4 py-3 text-sm text-zinc-600 transition hover:border-zinc-400 hover:bg-zinc-100">
            <span className="font-medium text-zinc-800">Pilih berkas .xlsx</span>
            <span className="mt-0.5 block truncate text-xs text-zinc-500">
              {file ? file.name : "Belum ada berkas dipilih"}
            </span>
            <input
              type="file"
              accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              onChange={handleFileChange}
              className="sr-only"
            />
          </label>

          <button
            type="button"
            onClick={handlePreview}
            disabled={!file || pending !== null}
            className="rounded-xl bg-zinc-950 px-5 py-3 text-sm font-semibold text-white transition hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {pending === "preview" ? "Membaca…" : "Pratinjau"}
          </button>
        </div>
      </section>

      {error ? <ErrorPanel error={error} /> : null}

      {preview ? (
        <>
          <section className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm sm:p-6">
            <StepHeading step="2" title="Periksa ringkasan" />
            <p className="mt-1 text-sm leading-6 text-zinc-500">
              Angka berikut dibaca langsung dari berkas. Tidak ada data yang disimpan sampai
              konfirmasi.
            </p>

            <dl className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Metric label="Panitia" value={String(preview.members.panitia)} />
              <Metric label="Peserta" value={String(preview.members.peserta)} />
              <Metric label="Item Dana Aman" value={String(preview.budgetItems.count)} />
              <Metric label="Bidang" value={String(preview.budgetItems.divisions.length)} />
            </dl>

            <div className="mt-4 rounded-xl border border-zinc-200 bg-zinc-50 p-4">
              <Row
                label="Total pagu Dana Aman"
                value={formatRupiah(preview.budgetItems.totalBudget)}
              />
              <Row
                label={`DEBET · ${preview.transactions.debetCount} transaksi`}
                value={formatRupiah(preview.transactions.debetTotal)}
              />
              <Row
                label={`KREDIT · ${preview.transactions.kreditItemCount} item dalam ${preview.transactions.kreditHeaderCount} nota`}
                value={formatRupiah(preview.transactions.kreditTotal)}
              />
              <div className="my-2 border-t border-zinc-200" />
              <Row label="Saldo awal file" value={formatRupiah(preview.initialBalance)} emphasis />
            </div>

            <p className="mt-3 text-xs leading-5 text-zinc-500">
              Duplikat kode kuitansi antar-grup: {preview.duplicateReceiptCodes}.
            </p>
          </section>

          <section className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm sm:p-6">
            <StepHeading step="3" title="Alokasi saldo awal" />
            <p className="mt-1 text-sm leading-6 text-zinc-500">
              Bagi saldo awal {formatRupiah(preview.initialBalance)} ke dompet pemegang kas. Jumlah
              alokasi harus sama persis dengan saldo awal berkas.
            </p>

            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <label className="block">
                <span className="text-sm font-medium text-zinc-700">Muni</span>
                <div className="mt-1 flex items-center rounded-xl border border-zinc-300 bg-white focus-within:border-zinc-900 focus-within:ring-2 focus-within:ring-zinc-900/10">
                  <span className="pl-3 text-sm text-zinc-400">Rp</span>
                  <input
                    inputMode="numeric"
                    value={muni}
                    onChange={(event) => setMuni(event.target.value.replace(/\D/g, ""))}
                    className="w-full bg-transparent px-2 py-2.5 text-right font-mono text-base tabular-nums text-zinc-950 outline-none"
                  />
                </div>
              </label>

              <label className="block">
                <span className="text-sm font-medium text-zinc-700">Riri</span>
                <div className="mt-1 flex items-center rounded-xl border border-zinc-300 bg-white focus-within:border-zinc-900 focus-within:ring-2 focus-within:ring-zinc-900/10">
                  <span className="pl-3 text-sm text-zinc-400">Rp</span>
                  <input
                    inputMode="numeric"
                    value={riri}
                    onChange={(event) => setRiri(event.target.value.replace(/\D/g, ""))}
                    className="w-full bg-transparent px-2 py-2.5 text-right font-mono text-base tabular-nums text-zinc-950 outline-none"
                  />
                </div>
              </label>
            </div>

            <div className="mt-3 flex items-center justify-between gap-3 rounded-xl bg-zinc-50 px-4 py-3 text-sm">
              <span className="text-zinc-500">Total alokasi</span>
              <span className="font-mono font-medium tabular-nums text-zinc-900">
                {formatRupiah(allocation.total)}
              </span>
            </div>

            {!allocation.matches ? (
              <p className="mt-2 text-xs leading-5 text-amber-700">
                {allocation.remaining > 0
                  ? `Kurang ${formatRupiah(allocation.remaining)} dari saldo awal.`
                  : `Lebih ${formatRupiah(Math.abs(allocation.remaining))} dari saldo awal.`}
              </p>
            ) : (
              <p className="mt-2 text-xs leading-5 text-emerald-700">
                Alokasi cocok dengan saldo awal berkas.
              </p>
            )}

            <button
              type="button"
              onClick={handleConfirm}
              disabled={pending !== null || !allocation.matches}
              className="mt-5 w-full rounded-xl bg-emerald-700 px-5 py-3 text-sm font-semibold text-white transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {pending === "confirm" ? "Menyimpan…" : "Konfirmasi & simpan impor"}
            </button>
          </section>
        </>
      ) : null}

      {summary ? <SummaryPanel summary={summary} /> : null}
    </div>
  );
}

function StepHeading({ step, title }: { step: string; title: string }) {
  return (
    <div className="flex items-center gap-2">
      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-zinc-950 text-xs font-semibold text-white">
        {step}
      </span>
      <h2 className="text-base font-semibold tracking-tight text-zinc-950">{title}</h2>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-zinc-200 bg-white px-3 py-3">
      <dt className="text-xs text-zinc-500">{label}</dt>
      <dd className="mt-1 font-mono text-lg font-semibold tabular-nums text-zinc-950">{value}</dd>
    </div>
  );
}

function Row({
  label,
  value,
  emphasis = false,
}: {
  label: string;
  value: string;
  emphasis?: boolean;
}) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-1">
      <span className={emphasis ? "text-sm font-medium text-zinc-700" : "text-sm text-zinc-500"}>
        {label}
      </span>
      <span
        className={`font-mono tabular-nums ${
          emphasis ? "text-base font-semibold text-zinc-950" : "text-sm text-zinc-800"
        }`}
      >
        {value}
      </span>
    </div>
  );
}

function ErrorPanel({ error }: { error: ApiError }) {
  return (
    <section
      role="alert"
      className="rounded-2xl border border-red-200 bg-red-50 p-5 text-sm text-red-800"
    >
      <p className="font-semibold">Impor belum dapat diproses</p>
      <p className="mt-1 leading-6">
        {error.message ?? "Terjadi kesalahan yang tidak dikenali. Silakan coba lagi."}
      </p>

      {error.duplicates && error.duplicates.length > 0 ? (
        <ul className="mt-3 space-y-1">
          {error.duplicates.map((duplicate) => (
            <li key={duplicate.code} className="font-mono text-xs tabular-nums">
              {duplicate.code} · baris {duplicate.rows.join(", ")}
            </li>
          ))}
        </ul>
      ) : null}

      {error.conflicts && error.conflicts.length > 0 ? (
        <ul className="mt-3 space-y-1">
          {error.conflicts.map((conflict) => (
            <li key={conflict.id} className="font-mono text-xs tabular-nums">
              {conflict.receiptCode ?? conflict.id}
              {conflict.transactionDate ? ` · ${conflict.transactionDate}` : ""}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function SummaryPanel({ summary }: { summary: Summary }) {
  return (
    <section className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 sm:p-6">
      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-emerald-700">
        Impor selesai
      </p>
      <h2 className="mt-1 text-lg font-semibold tracking-tight text-emerald-950">
        Pembukuan berhasil dimigrasikan
      </h2>
      <p className="mt-1 text-sm leading-6 text-emerald-800">
        Batch <span className="font-mono text-xs">{summary.importBatchId}</span>
      </p>

      <div className="mt-4 rounded-xl border border-emerald-200 bg-white p-4">
        <Row label="Panitia" value={String(summary.members.panitia)} />
        <Row label="Peserta" value={String(summary.members.peserta)} />
        <Row label="Item Dana Aman" value={String(summary.budgetItems.count)} />
        <Row
          label={`DEBET · ${summary.transactions.debetCount} transaksi`}
          value={formatRupiah(summary.transactions.debetTotal)}
        />
        <Row
          label={`KREDIT · ${summary.transactions.kreditItemCount} item`}
          value={formatRupiah(summary.transactions.kreditTotal)}
        />
        <div className="my-2 border-t border-zinc-200" />
        <Row label="Saldo awal Muni" value={formatRupiah(summary.wallets.muniInitialBalance)} />
        <Row label="Saldo awal Riri" value={formatRupiah(summary.wallets.ririInitialBalance)} />
        <Row label="Kas riil" value={formatRupiah(summary.kasRiil)} emphasis />
      </div>
    </section>
  );
}
