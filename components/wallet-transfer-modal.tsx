"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, type FormEvent } from "react";
import { ArrowLeftRight, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Select } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { todayInJakarta } from "@/lib/dates";
import { formatDate, formatDigits, formatRupiah } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { WalletBalance } from "@/lib/wallets/balance";
import type { WalletTransferView } from "@/lib/wallets/transfers";

function toAmount(value: string): number {
  if (!value.trim()) return 0;
  return Number.parseInt(value, 10);
}

export function WalletTransferModal({
  wallets,
  nextPath,
  variant = "secondary",
  className,
}: {
  wallets: WalletBalance[];
  nextPath: string;
  variant?: "hero" | "secondary";
  className?: string;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const activeWallets = useMemo(() => wallets.filter((wallet) => wallet.isActive), [wallets]);
  const [open, setOpen] = useState(false);
  const [fromWalletId, setFromWalletId] = useState(activeWallets[0]?.id ?? "");
  const [toWalletId, setToWalletId] = useState(activeWallets[1]?.id ?? activeWallets[0]?.id ?? "");
  const [amount, setAmount] = useState("");
  const [transferDate, setTransferDate] = useState(todayInJakarta());
  const [notes, setNotes] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedFrom = activeWallets.find((wallet) => wallet.id === fromWalletId);
  const parsedAmount = toAmount(amount);

  function openModal() {
    const first = activeWallets[0]?.id ?? "";
    const second = activeWallets[1]?.id ?? first;
    setFromWalletId(first);
    setToWalletId(second);
    setAmount("");
    setTransferDate(todayInJakarta());
    setNotes("");
    setError(null);
    setOpen(true);
  }

  function closeModal() {
    if (pending) return;
    setOpen(false);
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    setError(null);

    if (!fromWalletId || !toWalletId) {
      setError("Pilih kantong asal dan kantong tujuan.");
      return;
    }
    if (fromWalletId === toWalletId) {
      setError("Kantong asal dan kantong tujuan tidak boleh sama.");
      return;
    }
    if (!Number.isInteger(parsedAmount) || parsedAmount <= 0) {
      setError("Nominal pindah saldo harus lebih dari 0.");
      return;
    }
    if (selectedFrom && parsedAmount > selectedFrom.balance) {
      setError(`Saldo ${selectedFrom.holderName} hanya ${formatRupiah(selectedFrom.balance)}.`);
      return;
    }

    setPending(true);
    try {
      const response = await fetch("/api/wallet-transfers", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          fromWalletId,
          toWalletId,
          amount: parsedAmount,
          transferDate,
          notes: notes.trim() || null,
        }),
      });
      const body = (await response.json().catch(() => ({}))) as {
        message?: string;
        issues?: { message: string }[];
      };

      if (response.status === 401) {
        router.replace(`/login?next=${encodeURIComponent(nextPath)}`);
        return;
      }
      if (!response.ok) {
        throw new Error(
          body.issues?.[0]?.message ?? body.message ?? "Pindah saldo gagal disimpan. Coba lagi.",
        );
      }

      toast("Saldo antar-kantong berhasil dipindahkan.");
      setOpen(false);
      router.refresh();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Pindah saldo gagal disimpan.";
      setError(message);
      toast(message, "error");
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={openModal}
        disabled={activeWallets.length < 2}
        className={cn(
          "inline-flex h-11 items-center justify-center gap-2 rounded-control px-3.5 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50",
          variant === "hero"
            ? "border border-white/25 bg-white/10 text-white hover:bg-white/20"
            : "border border-line bg-surface text-ink hover:bg-canvas",
          className,
        )}
      >
        <ArrowLeftRight className="size-4" aria-hidden />
        Pindah saldo
      </button>

      <Dialog
        open={open}
        onClose={closeModal}
        title="Pindah saldo antar-kantong"
        description="Memindahkan uang antar-kantong tanpa mengubah pemasukan, pengeluaran, atau laporan LPJ."
        variant="sheet"
        dismissible={!pending}
        footer={
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={closeModal} disabled={pending}>
              Batal
            </Button>
            <Button type="submit" form="wallet-transfer-form" disabled={pending}>
              {pending ? "Memproses…" : "Simpan pindah saldo"}
            </Button>
          </div>
        }
      >
        <form id="wallet-transfer-form" onSubmit={handleSubmit} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Dari kantong" htmlFor="transfer-from-wallet">
              <Select
                id="transfer-from-wallet"
                value={fromWalletId}
                onChange={(event) => setFromWalletId(event.target.value)}
                required
              >
                {activeWallets.map((wallet) => (
                  <option key={wallet.id} value={wallet.id}>
                    {wallet.holderName} · {formatRupiah(wallet.balance)}
                  </option>
                ))}
              </Select>
            </Field>

            <Field label="Ke kantong" htmlFor="transfer-to-wallet">
              <Select
                id="transfer-to-wallet"
                value={toWalletId}
                onChange={(event) => setToWalletId(event.target.value)}
                required
              >
                {activeWallets.map((wallet) => (
                  <option key={wallet.id} value={wallet.id}>
                    {wallet.holderName} · {formatRupiah(wallet.balance)}
                  </option>
                ))}
              </Select>
            </Field>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field
              label="Nominal"
              htmlFor="transfer-amount"
              hint={selectedFrom ? `Tersedia ${formatRupiah(selectedFrom.balance)}` : undefined}
            >
              <div className="relative">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted">
                  Rp
                </span>
                <Input
                  id="transfer-amount"
                  inputMode="numeric"
                  value={formatDigits(amount)}
                  onChange={(event) => setAmount(event.target.value.replace(/\D/g, ""))}
                  placeholder="0"
                  required
                  className="pl-9 text-right font-mono font-semibold tabular-nums"
                />
              </div>
            </Field>

            <Field label="Tanggal pindah saldo" htmlFor="transfer-date">
              <Input
                id="transfer-date"
                type="date"
                value={transferDate}
                onChange={(event) => setTransferDate(event.target.value)}
                required
              />
            </Field>
          </div>

          <Field label="Catatan (opsional)" htmlFor="transfer-notes">
            <Input
              id="transfer-notes"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="Contoh: Top up DANA dari kas tunai"
            />
          </Field>

          {error ? (
            <p
              role="alert"
              className="rounded-control bg-danger-soft px-3 py-2 text-sm text-danger"
            >
              {error}
            </p>
          ) : null}
        </form>
      </Dialog>
    </>
  );
}

export function WalletTransferList({
  transfers,
  nextPath,
  title = "Riwayat pindah saldo",
}: {
  transfers: WalletTransferView[];
  nextPath: string;
  title?: string;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [target, setTarget] = useState<WalletTransferView | null>(null);
  const [pending, setPending] = useState(false);

  if (transfers.length === 0) return null;

  async function handleConfirmCancel() {
    if (!target || pending) return;
    setPending(true);
    try {
      const response = await fetch(`/api/wallet-transfers/${target.id}`, {
        method: "DELETE",
      });
      const body = (await response.json().catch(() => ({}))) as { message?: string };
      if (response.status === 401) {
        router.replace(`/login?next=${encodeURIComponent(nextPath)}`);
        return;
      }
      if (!response.ok) {
        throw new Error(body.message ?? "Pembatalan pindah saldo gagal. Coba lagi.");
      }

      toast("Pindah saldo dibatalkan. Saldo kedua kantong telah dikembalikan.");
      setTarget(null);
      router.refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Pembatalan pindah saldo gagal.", "error");
    } finally {
      setPending(false);
    }
  }

  return (
    <section>
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-lg font-semibold tracking-tight text-ink">{title}</h2>
        <span className="text-sm text-muted tabular-nums">{transfers.length} catatan</span>
      </div>

      <div className="overflow-hidden rounded-card border border-line bg-surface">
        <ul className="divide-y divide-line">
          {transfers.map((transfer) => (
            <li
              key={transfer.id}
              className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
            >
              <div className="min-w-0 flex-1">
                <p className="font-medium text-ink">
                  {transfer.fromWalletName} → {transfer.toWalletName}
                </p>
                <p className="mt-0.5 text-sm text-muted">
                  {formatDate(transfer.transferDate)}
                  {transfer.notes ? ` · ${transfer.notes}` : ""}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className="font-mono font-semibold tabular-nums text-ink">
                  {formatRupiah(transfer.amount)}
                </span>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => setTarget(transfer)}
                  aria-label={`Batalkan pindah saldo ${transfer.fromWalletName} ke ${transfer.toWalletName}`}
                >
                  <Trash2 className="size-3.5 text-danger" aria-hidden />
                  Batalkan
                </Button>
              </div>
            </li>
          ))}
        </ul>
      </div>

      <ConfirmDialog
        open={target !== null}
        title="Batalkan pindah saldo?"
        description={
          target
            ? `Pemindahan ${formatRupiah(target.amount)} dari ${target.fromWalletName} ke ${target.toWalletName} akan dibatalkan dan saldo kedua kantong dikembalikan.`
            : ""
        }
        confirmLabel="Batalkan pindah saldo"
        pending={pending}
        onConfirm={handleConfirmCancel}
        onClose={() => {
          if (!pending) setTarget(null);
        }}
      />
    </section>
  );
}
