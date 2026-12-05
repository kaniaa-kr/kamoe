"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, type ChangeEvent, type DragEvent } from "react";
import { Check, CheckCircle2, TriangleAlert, Upload } from "lucide-react";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { formatDigits, formatRupiah } from "@/lib/format";
import type { ImportStatus } from "@/lib/import/status";
import { cn } from "@/lib/utils";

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
    muniDanaInitialBalance: number;
    ririInitialBalance: number;
    totalInitialBalance: number;
  };
  kasRiil: number;
};

type DuplicateDetail = { code: string; rows: number[] };
type ConflictDetail = {
  id: string;
  tanggal: string;
  deskripsi: string;
  jumlah: number;
};

type ApiError = {
  error?: string;
  message?: string;
  duplicates?: DuplicateDetail[];
  conflicts?: ConflictDetail[];
};

const STEPS = ["Pilih file", "Periksa hasil", "Bagi saldo"] as const;

function toAmount(value: string): number {
  if (!value.trim()) return 0;
  return Number.parseInt(value, 10);
}

export function ImportClient({ initialStatus }: { initialStatus: ImportStatus }) {
  const router = useRouter();
  const { toast } = useToast();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [pending, setPending] = useState<"preview" | "confirm" | null>(null);
  const [muni, setMuni] = useState("");
  const [muniDana, setMuniDana] = useState("0");
  const [riri, setRiri] = useState("");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [dragActive, setDragActive] = useState(false);

  const allocation = useMemo(() => {
    const muniValue = toAmount(muni);
    const muniDanaValue = toAmount(muniDana);
    const ririValue = toAmount(riri);
    const valid =
      Number.isInteger(muniValue) &&
      Number.isInteger(muniDanaValue) &&
      Number.isInteger(ririValue) &&
      muniValue >= 0 &&
      muniDanaValue >= 0 &&
      ririValue >= 0;
    const total = valid ? muniValue + muniDanaValue + ririValue : 0;
    return {
      muni: valid ? muniValue : 0,
      muniDana: valid ? muniDanaValue : 0,
      riri: valid ? ririValue : 0,
      total,
      valid,
      matches: preview ? valid && total === preview.initialBalance : false,
      remaining: preview ? preview.initialBalance - total : 0,
    };
  }, [muni, muniDana, riri, preview]);

  const currentStep = summary ? 4 : preview ? 2 : 1;

  function acceptFile(selected: File | null) {
    setFile(selected);
    setPreview(null);
    setSummary(null);
    setError(null);
  }

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    acceptFile(event.target.files?.[0] ?? null);
  }

  function handleDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    setDragActive(false);
    const dropped = event.dataTransfer.files?.[0] ?? null;
    if (!dropped) return;
    if (!dropped.name.toLowerCase().endsWith(".xlsx")) {
      setError({ message: "Pilih file Excel berakhiran .xlsx." });
      return;
    }
    acceptFile(dropped);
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
      setMuniDana("0");
      setRiri("0");
    } catch {
      setError({
        message: "File tidak bisa dibaca. Periksa koneksi lalu coba lagi.",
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
      form.set("initial_balance_muni_dana", String(allocation.muniDana));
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
        setConfirmOpen(false);
        return;
      }

      setSummary(body.summary);
      setPreview(null);
      setFile(null);
      setConfirmOpen(false);
      toast("Impor selesai. Pembukuan sudah masuk.");
      router.refresh();
    } catch {
      setError({
        message: "Impor gagal karena koneksi terputus. Data belum tentu tersimpan.",
      });
      setConfirmOpen(false);
    } finally {
      setPending(null);
    }
  }

  return (
    <div className="space-y-4">
      <DatabaseStatusPanel status={initialStatus} />

      <ol className="grid grid-cols-3 gap-2">
        {STEPS.map((step, index) => {
          const number = index + 1;
          const done = currentStep > number;
          const active = currentStep === number;
          return (
            <li
              key={step}
              className={cn(
                "flex flex-col items-start gap-1 rounded-control border px-2.5 py-2 sm:flex-row sm:items-center sm:gap-2",
                active
                  ? "border-primary bg-primary-soft text-primary"
                  : done
                    ? "border-success/30 bg-success-soft text-success"
                    : "border-line bg-surface text-muted",
              )}
            >
              <span
                className={cn(
                  "grid size-6 shrink-0 place-items-center rounded-full text-xs font-semibold",
                  active
                    ? "bg-primary text-white"
                    : done
                      ? "bg-success text-white"
                      : "bg-canvas text-muted",
                )}
              >
                {done ? <Check className="size-3.5" aria-hidden /> : number}
              </span>
              <span className="text-sm font-medium leading-tight">{step}</span>
            </li>
          );
        })}
      </ol>

      <section className="rounded-card border border-line bg-surface p-4 sm:p-6">
        <h2 className="text-lg font-semibold tracking-tight text-ink">Pilih file</h2>
        <p className="mt-1 text-sm leading-6 text-muted">
          Gunakan file asli PEMBUKUAN PARTISI 2026. File tidak diubah oleh sistem.
        </p>

        <label
          onDragOver={(event) => {
            event.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={handleDrop}
          className={cn(
            "mt-4 flex cursor-pointer flex-col items-center justify-center gap-2 rounded-card border-2 border-dashed px-4 py-9 text-center transition-colors",
            dragActive
              ? "border-primary bg-primary-soft/50"
              : "border-line bg-canvas hover:border-primary/40",
          )}
        >
          <span className="grid size-12 place-items-center rounded-full bg-primary-soft text-primary">
            <Upload className="size-5" aria-hidden />
          </span>
          <span className="font-semibold text-ink">
            Pilih atau tarik file Excel PEMBUKUAN PARTISI 2026
          </span>
          <span className="max-w-full truncate text-sm text-muted">
            {file ? file.name : "Belum ada file dipilih"}
          </span>
          <input
            type="file"
            accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            onChange={handleFileChange}
            className="sr-only"
          />
        </label>

        <div className="mt-4 flex justify-end">
          <Button onClick={handlePreview} disabled={!file || pending !== null}>
            {pending === "preview" ? "Memeriksa…" : "Periksa file"}
          </Button>
        </div>
      </section>

      {error ? <ErrorPanel error={error} /> : null}

      {preview ? (
        <>
          <section className="rounded-card border border-line bg-surface p-4 sm:p-6">
            <h2 className="text-lg font-semibold tracking-tight text-ink">Periksa hasil</h2>
            <p className="mt-1 text-sm leading-6 text-muted">
              Angka berikut dibaca langsung dari file. Belum ada data yang disimpan.
            </p>

            <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
              <Metric label="Panitia" value={String(preview.members.panitia)} />
              <Metric label="Peserta" value={String(preview.members.peserta)} />
              <Metric label="Bidang" value={String(preview.budgetItems.divisions.length)} />
              <Metric
                label="Total anggaran"
                value={formatRupiah(preview.budgetItems.totalBudget)}
              />
              <Metric label="Saldo awal" value={formatRupiah(preview.initialBalance)} />
            </div>

            <div className="mt-3 rounded-control bg-canvas p-4">
              <Row
                label={`Pemasukan (${preview.transactions.debetCount} transaksi)`}
                value={formatRupiah(preview.transactions.debetTotal)}
              />
              <Row
                label={`Pengeluaran (${preview.transactions.kreditItemCount} item dalam ${preview.transactions.kreditHeaderCount} nota)`}
                value={formatRupiah(preview.transactions.kreditTotal)}
              />
              <div className="my-2 border-t border-line" />
              <Row label="Item anggaran" value={String(preview.budgetItems.count)} emphasis />
            </div>

            {preview.duplicateReceiptCodes > 0 ? (
              <div className="mt-3 flex gap-2 rounded-control bg-warning-soft px-3 py-2.5 text-sm text-warning">
                <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
                <p className="leading-6">
                  Ada {preview.duplicateReceiptCodes} nomor nota yang dipakai lebih dari sekali.
                  Perbaiki nomor nota di file Excel, lalu periksa ulang.
                </p>
              </div>
            ) : null}
          </section>

          <section className="rounded-card border border-line bg-surface p-4 sm:p-6">
            <h2 className="text-lg font-semibold tracking-tight text-ink">Bagi saldo awal</h2>
            <p className="mt-1 text-sm leading-6 text-muted">
              Bagi saldo awal {formatRupiah(preview.initialBalance)} ke tiga kantong. Jumlahnya
              harus sama persis.
            </p>

            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              <Field label="Muni (Tunai)" htmlFor="saldo-muni">
                <div className="relative">
                  <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted">
                    Rp
                  </span>
                  <Input
                    id="saldo-muni"
                    inputMode="numeric"
                    value={formatDigits(muni)}
                    onChange={(event) => setMuni(event.target.value.replace(/\D/g, ""))}
                    className="pl-9 text-right font-mono font-semibold tabular-nums"
                  />
                </div>
              </Field>

              <Field label="Muni (DANA)" htmlFor="saldo-muni-dana">
                <div className="relative">
                  <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted">
                    Rp
                  </span>
                  <Input
                    id="saldo-muni-dana"
                    inputMode="numeric"
                    value={formatDigits(muniDana)}
                    onChange={(event) => setMuniDana(event.target.value.replace(/\D/g, ""))}
                    className="pl-9 text-right font-mono font-semibold tabular-nums"
                  />
                </div>
              </Field>

              <Field label="Riri" htmlFor="saldo-riri">
                <div className="relative">
                  <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted">
                    Rp
                  </span>
                  <Input
                    id="saldo-riri"
                    inputMode="numeric"
                    value={formatDigits(riri)}
                    onChange={(event) => setRiri(event.target.value.replace(/\D/g, ""))}
                    className="pl-9 text-right font-mono font-semibold tabular-nums"
                  />
                </div>
              </Field>
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-control bg-canvas px-4 py-3 text-sm">
              <span className="text-muted">Total dibagi</span>
              <span className="font-mono font-semibold tabular-nums text-ink">
                {formatRupiah(allocation.total)}
              </span>
            </div>

            <p className={cn("mt-2 text-sm", allocation.matches ? "text-success" : "text-warning")}>
              {allocation.matches
                ? "Jumlah sudah pas dengan saldo awal file."
                : allocation.remaining > 0
                  ? `Masih kurang ${formatRupiah(allocation.remaining)}.`
                  : `Lebih ${formatRupiah(Math.abs(allocation.remaining))}.`}
            </p>

            <Button
              className="mt-4 w-full"
              disabled={!allocation.matches || pending !== null}
              onClick={() => setConfirmOpen(true)}
            >
              {pending === "confirm" ? "Menyimpan…" : "Simpan hasil impor"}
            </Button>
          </section>
        </>
      ) : null}

      {summary ? <SummaryPanel summary={summary} /> : null}

      <ConfirmDialog
        open={confirmOpen}
        title="Simpan hasil impor?"
        description="Data dari file akan masuk ke pembukuan. Pastikan pembagian saldo awal sudah benar."
        confirmLabel="Simpan hasil impor"
        tone="primary"
        pending={pending === "confirm"}
        onConfirm={handleConfirm}
        onClose={() => {
          if (pending !== "confirm") setConfirmOpen(false);
        }}
      />
    </div>
  );
}

function DatabaseStatusPanel({ status }: { status: ImportStatus }) {
  const lastImport = status.lastImportAt
    ? new Intl.DateTimeFormat("id-ID", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "Asia/Jakarta",
      }).format(new Date(status.lastImportAt))
    : null;

  return (
    <section className="rounded-card border border-line bg-surface p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-ink">Status database</h2>
          <p className="mt-1 text-sm leading-6 text-muted">
            {status.isFilled
              ? "Database sudah berisi pembukuan hasil impor sebelumnya."
              : "Database masih kosong. Belum ada pembukuan yang masuk."}
          </p>
        </div>
        <span
          className={cn(
            "rounded-full px-3 py-1 text-xs font-semibold",
            status.isFilled ? "bg-success-soft text-success" : "bg-canvas text-muted",
          )}
        >
          {status.isFilled ? "Sudah berisi" : "Kosong"}
        </span>
      </div>

      <dl className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <div className="rounded-control bg-canvas px-3 py-2">
          <dt className="text-sm text-muted">Panitia</dt>
          <dd className="mt-0.5 font-mono font-semibold tabular-nums text-ink">
            {status.memberCounts.panitia}
          </dd>
        </div>
        <div className="rounded-control bg-canvas px-3 py-2">
          <dt className="text-sm text-muted">Peserta</dt>
          <dd className="mt-0.5 font-mono font-semibold tabular-nums text-ink">
            {status.memberCounts.peserta}
          </dd>
        </div>
        <div className="rounded-control bg-canvas px-3 py-2">
          <dt className="text-sm text-muted">Transaksi aktif</dt>
          <dd className="mt-0.5 font-mono font-semibold tabular-nums text-ink">
            {status.transactionCount.active}
          </dd>
        </div>
        <div className="rounded-control bg-canvas px-3 py-2">
          <dt className="text-sm text-muted">Transaksi terhapus</dt>
          <dd className="mt-0.5 font-mono font-semibold tabular-nums text-ink">
            {status.transactionCount.deleted}
          </dd>
        </div>
      </dl>

      <p className="mt-3 text-sm text-muted">
        {lastImport ? `Impor terakhir: ${lastImport}.` : "Belum ada riwayat impor yang tercatat."}
      </p>
    </section>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-control border border-line bg-canvas px-3 py-2.5">
      <div className="flex items-start justify-between gap-1">
        <p className="text-sm text-muted">{label}</p>
        <CheckCircle2 className="size-4 shrink-0 text-success" aria-hidden />
      </div>
      <p className="mt-1 font-mono text-base font-semibold tabular-nums text-ink">{value}</p>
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
      <span className={emphasis ? "text-sm font-medium text-ink" : "text-sm text-muted"}>
        {label}
      </span>
      <span
        className={cn(
          "font-mono tabular-nums",
          emphasis ? "text-base font-semibold text-ink" : "text-sm text-ink",
        )}
      >
        {value}
      </span>
    </div>
  );
}

function ErrorPanel({ error }: { error: ApiError }) {
  return (
    <section role="alert" className="rounded-card bg-danger-soft p-4 text-sm text-danger sm:p-5">
      <div className="flex gap-2">
        <TriangleAlert className="mt-0.5 size-5 shrink-0" aria-hidden />
        <div className="min-w-0">
          <p className="font-semibold">Impor belum bisa diproses</p>
          <p className="mt-1 leading-6">
            {error.message ?? "File tidak bisa dibaca. Periksa isinya lalu coba lagi."}
          </p>

          {error.duplicates && error.duplicates.length > 0 ? (
            <ul className="mt-2 space-y-1">
              {error.duplicates.map((duplicate) => (
                <li key={duplicate.code} className="tabular-nums">
                  Nomor nota {duplicate.code} muncul di baris {duplicate.rows.join(", ")}. Satu
                  nomor nota hanya boleh dipakai sekali.
                </li>
              ))}
            </ul>
          ) : null}

          {error.conflicts && error.conflicts.length > 0 ? (
            <>
              <p className="mt-2 leading-6">
                Transaksi manual berikut masih memakai data hasil impor sebelumnya. Hapus atau ubah
                dulu transaksi ini, baru jalankan impor ulang.
              </p>
              <ul className="mt-2 space-y-1">
                {error.conflicts.map((conflict) => (
                  <li key={conflict.id} className="font-mono tabular-nums">
                    {conflict.tanggal} · {conflict.deskripsi} · {formatRupiah(conflict.jumlah)}
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </div>
      </div>
    </section>
  );
}

function SummaryPanel({ summary }: { summary: Summary }) {
  return (
    <section className="rounded-card border border-success/20 bg-success-soft p-4 sm:p-6">
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-surface text-success">
          <CheckCircle2 className="size-5" aria-hidden />
        </span>
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-ink">Impor selesai</h2>
          <p className="mt-1 text-sm leading-6 text-muted">
            Pembukuan PARTISI 2026 sudah masuk ke aplikasi.
          </p>
        </div>
      </div>

      <div className="mt-4 rounded-control bg-surface p-4">
        <Row label="Panitia" value={String(summary.members.panitia)} />
        <Row label="Peserta" value={String(summary.members.peserta)} />
        <Row label="Item anggaran" value={String(summary.budgetItems.count)} />
        <Row
          label={`Pemasukan (${summary.transactions.debetCount} transaksi)`}
          value={formatRupiah(summary.transactions.debetTotal)}
        />
        <Row
          label={`Pengeluaran (${summary.transactions.kreditItemCount} item)`}
          value={formatRupiah(summary.transactions.kreditTotal)}
        />
        <div className="my-2 border-t border-line" />
        <Row
          label="Saldo awal Muni (Tunai)"
          value={formatRupiah(summary.wallets.muniInitialBalance)}
        />
        <Row
          label="Saldo awal Muni (DANA)"
          value={formatRupiah(summary.wallets.muniDanaInitialBalance)}
        />
        <Row label="Saldo awal Riri" value={formatRupiah(summary.wallets.ririInitialBalance)} />
        <Row label="Uang kas sekarang" value={formatRupiah(summary.kasRiil)} emphasis />
      </div>
    </section>
  );
}
