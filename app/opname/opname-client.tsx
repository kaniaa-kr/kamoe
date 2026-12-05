"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, type FormEvent } from "react";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Textarea } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { todayInJakarta } from "@/lib/dates";
import { formatDigits, formatRupiah } from "@/lib/format";

type WalletBalance = {
  id: string;
  holderName: string;
  channel: string;
  balance: number;
};

type Draft = {
  physical: string;
  bank: string;
};

type ApiResponse = {
  ok?: boolean;
  message?: string;
  issues?: { message: string }[];
};

function toAmount(value: string): number {
  if (!value.trim()) return 0;
  return Number(value);
}

function walletLabel(wallet: WalletBalance): string {
  return `Kas ${wallet.holderName} (${wallet.channel.toLowerCase() === "cash" ? "tunai" : wallet.channel.toLowerCase()})`;
}

function emptyDrafts(wallets: WalletBalance[]): Record<string, Draft> {
  return Object.fromEntries(
    wallets.map((wallet) => [wallet.holderName, { physical: "", bank: "" }]),
  );
}

function DifferenceBadge({ difference }: { difference: number }) {
  if (difference === 0) {
    return (
      <StatusBadge tone="success" dot>
        Pas
      </StatusBadge>
    );
  }
  if (difference > 0) {
    return <StatusBadge tone="warning">Lebih {formatRupiah(difference)}</StatusBadge>;
  }
  return <StatusBadge tone="danger">Kurang {formatRupiah(Math.abs(difference))}</StatusBadge>;
}

function RupiahInput({
  id,
  value,
  onChange,
  label,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  label: string;
}) {
  return (
    <Field label={label} htmlFor={id}>
      <div className="relative">
        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted">
          Rp
        </span>
        <Input
          id={id}
          inputMode="numeric"
          value={formatDigits(value)}
          onChange={(event) => onChange(event.target.value.replace(/\D/g, ""))}
          placeholder="0"
          className="pl-9 text-right font-mono font-semibold tabular-nums"
        />
      </div>
    </Field>
  );
}

export function OpnameClient({ wallets }: { wallets: WalletBalance[] }) {
  const router = useRouter();
  const { toast } = useToast();
  const [drafts, setDrafts] = useState<Record<string, Draft>>(() => emptyDrafts(wallets));
  const [reason, setReason] = useState("");
  const [pending, setPending] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [reasonError, setReasonError] = useState<string | null>(null);

  const rows = useMemo(
    () =>
      wallets.map((wallet) => {
        const draft = drafts[wallet.holderName] ?? { physical: "", bank: "" };
        const touched = draft.physical.trim() !== "" || draft.bank.trim() !== "";
        const actual = toAmount(draft.physical) + toAmount(draft.bank);
        return {
          wallet,
          draft,
          touched,
          actual,
          difference: actual - wallet.balance,
        };
      }),
    [drafts, wallets],
  );

  function update(holderName: string, patch: Partial<Draft>) {
    setDrafts((current) => ({
      ...current,
      [holderName]: { ...current[holderName], ...patch },
    }));
  }

  function handleReview(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    setFormError(null);
    setReasonError(null);

    const incomplete = rows.some(
      (row) => row.draft.physical.trim() === "" || row.draft.bank.trim() === "",
    );
    if (incomplete) {
      setFormError("Isi uang tunai dan saldo rekening untuk setiap kantong.");
      return;
    }

    const hasDifference = rows.some((row) => row.difference !== 0);
    if (hasDifference && !reason.trim()) {
      setReasonError("Alasan penyesuaian wajib diisi karena ada selisih.");
      return;
    }

    setConfirmOpen(true);
  }

  async function handleConfirm() {
    if (pending) return;
    setPending(true);
    setFormError(null);

    const payload = {
      transactionDate: todayInJakarta(),
      reason: reason.trim() || undefined,
      wallets: Object.fromEntries(
        rows.map((row) => [
          row.wallet.holderName,
          {
            physicalAmount: toAmount(row.draft.physical),
            bankAmount: toAmount(row.draft.bank),
          },
        ]),
      ),
    };

    try {
      const response = await fetch("/api/opname", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = (await response.json().catch(() => ({}))) as ApiResponse;

      if (response.status === 401) {
        router.replace("/login?next=/opname");
        return;
      }
      if (!response.ok) {
        throw new Error(
          body.issues?.[0]?.message ?? body.message ?? "Hasil cek kas gagal disimpan. Coba lagi.",
        );
      }

      toast("Hasil cek kas tersimpan.");
      setConfirmOpen(false);
      setReason("");
      setDrafts(emptyDrafts(wallets));
      router.refresh();
    } catch (error) {
      const text = error instanceof Error ? error.message : "Hasil cek kas gagal disimpan.";
      setConfirmOpen(false);
      setFormError(text);
      toast(text, "error");
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <form onSubmit={handleReview} className="space-y-4">
        <div className="grid gap-4 lg:grid-cols-3">
          {rows.map(({ wallet, draft, touched, actual, difference }) => (
            <section
              key={wallet.id}
              className="rounded-card border border-line bg-surface p-4 sm:p-5"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-lg font-semibold tracking-tight text-ink">
                    {wallet.holderName}
                  </h2>
                  <p className="text-sm text-muted">{walletLabel(wallet)}</p>
                </div>
                <div className="text-right">
                  <p className="text-sm text-muted">Saldo menurut aplikasi</p>
                  <p className="font-mono font-semibold tabular-nums text-ink">
                    {formatRupiah(wallet.balance)}
                  </p>
                </div>
              </div>

              <div className="mt-4 space-y-3">
                <RupiahInput
                  id={`${wallet.id}-physical`}
                  label="Uang tunai yang ada"
                  value={draft.physical}
                  onChange={(value) => update(wallet.holderName, { physical: value })}
                />
                <RupiahInput
                  id={`${wallet.id}-bank`}
                  label="Saldo rekening"
                  value={draft.bank}
                  onChange={(value) => update(wallet.holderName, { bank: value })}
                />
              </div>

              <div className="mt-4 flex items-center justify-between gap-3 rounded-control bg-canvas px-3 py-3">
                <div className="min-w-0">
                  <p className="text-sm text-muted">Total uang yang ada</p>
                  <p className="font-mono text-xl font-semibold tabular-nums text-ink">
                    {touched ? formatRupiah(actual) : "Belum diisi"}
                  </p>
                </div>
                {touched ? <DifferenceBadge difference={difference} /> : null}
              </div>
            </section>
          ))}
        </div>

        <section className="rounded-card border border-line bg-surface p-4 sm:p-5">
          <Field
            label="Alasan penyesuaian"
            htmlFor="opname-reason"
            error={reasonError}
            hint="Wajib diisi jika ada selisih. Contoh: uang tunai kurang karena biaya tak tercatat."
          >
            <Textarea
              id="opname-reason"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              rows={3}
              placeholder="Tulis alasan selisih"
            />
          </Field>

          {formError ? (
            <p
              role="alert"
              className="mt-3 rounded-control bg-danger-soft px-3 py-2 text-sm text-danger"
            >
              {formError}
            </p>
          ) : null}

          <div className="mt-4 flex justify-end">
            <Button type="submit" disabled={pending}>
              Simpan hasil cek kas
            </Button>
          </div>
        </section>
      </form>

      <Dialog
        open={confirmOpen}
        onClose={() => {
          if (!pending) setConfirmOpen(false);
        }}
        title="Simpan hasil cek kas?"
        description="Periksa selisih tiap pemegang kas sebelum menyimpan."
        variant="sheet"
        dismissible={!pending}
        footer={
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={() => setConfirmOpen(false)} disabled={pending}>
              Batal
            </Button>
            <Button onClick={handleConfirm} disabled={pending}>
              {pending ? "Menyimpan…" : "Simpan hasil cek kas"}
            </Button>
          </div>
        }
      >
        <div className="space-y-3">
          {rows.map((row) => (
            <div
              key={row.wallet.id}
              className="rounded-control border border-line bg-canvas px-3 py-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="font-medium text-ink">{row.wallet.holderName}</p>
                <DifferenceBadge difference={row.difference} />
              </div>
              <div className="mt-1 flex items-center justify-between gap-2 text-sm text-muted">
                <span>Saldo menurut aplikasi</span>
                <span className="font-mono tabular-nums">{formatRupiah(row.wallet.balance)}</span>
              </div>
              <div className="flex items-center justify-between gap-2 text-sm text-muted">
                <span>Total uang yang ada</span>
                <span className="font-mono tabular-nums">{formatRupiah(row.actual)}</span>
              </div>
            </div>
          ))}
          <p className="text-sm text-muted">Pemeriksaan ini tercatat di riwayat.</p>
        </div>
      </Dialog>
    </>
  );
}
