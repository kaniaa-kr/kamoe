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

type ApiResponse = {
  ok?: boolean;
  message?: string;
  issues?: { message: string }[];
};

function toAmount(value: string): number {
  if (!value.trim()) return 0;
  return Number(value);
}

function isDana(wallet: WalletBalance): boolean {
  return wallet.channel.toLowerCase() === "dana";
}

function channelName(wallet: WalletBalance): string {
  return isDana(wallet) ? "DANA" : "Tunai";
}

function inputLabel(wallet: WalletBalance): string {
  return isDana(wallet) ? "Saldo DANA di aplikasi" : "Uang tunai yang ada";
}

function emptyDrafts(wallets: WalletBalance[]): Record<string, string> {
  return Object.fromEntries(wallets.map((wallet) => [wallet.holderName, ""]));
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

export function OpnameClient({ wallets }: { wallets: WalletBalance[] }) {
  const router = useRouter();
  const { toast } = useToast();
  const [drafts, setDrafts] = useState<Record<string, string>>(() => emptyDrafts(wallets));
  const [reason, setReason] = useState("");
  const [pending, setPending] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [reasonError, setReasonError] = useState<string | null>(null);

  const rows = useMemo(
    () =>
      wallets.map((wallet) => {
        const stored = drafts[wallet.holderName];
        const raw = typeof stored === "string" ? stored : "";
        const touched = raw.trim() !== "";
        const actual = toAmount(raw);
        return { wallet, raw, touched, actual, difference: actual - wallet.balance };
      }),
    [drafts, wallets],
  );

  function handleReview(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    setFormError(null);
    setReasonError(null);

    const incomplete = rows.some((row) => !row.touched);
    if (incomplete) {
      setFormError("Isi jumlah untuk setiap kantong. Isi 0 jika kosong.");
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
        rows.map((row) => {
          const amount = toAmount(row.raw);
          const cash = isDana(row.wallet) ? 0 : amount;
          const bank = isDana(row.wallet) ? amount : 0;
          return [row.wallet.holderName, { physicalAmount: cash, bankAmount: bank }];
        }),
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
          {rows.map(({ wallet, raw, touched, actual, difference }) => (
            <section
              key={wallet.id}
              className="flex flex-col rounded-card border border-line bg-surface p-4 sm:p-5"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-lg font-semibold tracking-tight text-ink">
                    {wallet.holderName}
                  </h2>
                  <p className="text-sm text-muted">{channelName(wallet)}</p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-sm text-muted">Menurut aplikasi</p>
                  <p className="font-mono font-semibold tabular-nums text-ink">
                    {formatRupiah(wallet.balance)}
                  </p>
                </div>
              </div>

              <div className="mt-5">
                <Field label={inputLabel(wallet)} htmlFor={`${wallet.id}-amount`}>
                  <div className="relative">
                    <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted">
                      Rp
                    </span>
                    <Input
                      id={`${wallet.id}-amount`}
                      inputMode="numeric"
                      value={formatDigits(raw)}
                      onChange={(event) =>
                        setDrafts((current) => ({
                          ...current,
                          [wallet.holderName]: event.target.value.replace(/\D/g, ""),
                        }))
                      }
                      placeholder="0"
                      className="pl-9 text-right font-mono font-semibold tabular-nums"
                    />
                  </div>
                </Field>
              </div>

              <div className="mt-4 flex items-center justify-between gap-3 rounded-control bg-canvas px-4 py-3.5">
                <div className="min-w-0">
                  <p className="text-sm text-muted">Selisih</p>
                  {touched ? (
                    <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-ink">
                      {formatRupiah(difference)}
                    </p>
                  ) : (
                    <p className="mt-1 text-base font-medium text-muted">Belum diisi</p>
                  )}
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
        description="Periksa selisih tiap kantong sebelum menyimpan."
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
                <span>Menurut aplikasi</span>
                <span className="font-mono tabular-nums">{formatRupiah(row.wallet.balance)}</span>
              </div>
              <div className="flex items-center justify-between gap-2 text-sm text-muted">
                <span>Yang ada</span>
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
