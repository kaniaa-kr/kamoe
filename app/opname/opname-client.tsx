"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, type FormEvent } from "react";
import { todayInJakarta } from "@/lib/dates";
import { formatRupiah } from "@/lib/format";

type WalletBalance = {
  id: string;
  holderName: string;
  channel: string;
  balance: number;
};

type Draft = {
  physical: string;
  bank: string;
  notes: string;
};

type ApiResponse = {
  ok?: boolean;
  message?: string;
  sessionId?: string;
  wallets?: Record<
    string,
    {
      systemBalance: number;
      actualAmount: number;
      difference: number;
      adjustmentTransactionId?: string;
    }
  >;
  adjustments?: { id: string; totalAmount: number }[];
};

function toAmount(value: string): number {
  if (!value.trim()) return 0;
  return Number(value);
}

export function OpnameClient({ wallets }: { wallets: WalletBalance[] }) {
  const router = useRouter();
  const [drafts, setDrafts] = useState<Record<string, Draft>>(() =>
    Object.fromEntries(
      wallets.map((wallet) => [wallet.holderName, { physical: "", bank: "", notes: "" }]),
    ),
  );
  const [reason, setReason] = useState("");
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [result, setResult] = useState<ApiResponse | null>(null);

  const rows = useMemo(
    () =>
      wallets.map((wallet) => {
        const draft = drafts[wallet.holderName] ?? { physical: "", bank: "", notes: "" };
        const actual = toAmount(draft.physical) + toAmount(draft.bank);
        return {
          wallet,
          draft,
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

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    setMessage(null);
    setResult(null);

    const payload = {
      transactionDate: todayInJakarta(),
      reason: reason.trim() || undefined,
      wallets: {
        Muni: {
          physicalAmount: toAmount(drafts.Muni?.physical ?? ""),
          bankAmount: toAmount(drafts.Muni?.bank ?? ""),
          notes: drafts.Muni?.notes.trim() || undefined,
        },
        Riri: {
          physicalAmount: toAmount(drafts.Riri?.physical ?? ""),
          bankAmount: toAmount(drafts.Riri?.bank ?? ""),
          notes: drafts.Riri?.notes.trim() || undefined,
        },
      },
    };

    setPending(true);
    try {
      const response = await fetch("/api/opname", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = (await response.json().catch(() => ({}))) as ApiResponse & {
        issues?: { message: string }[];
      };

      if (response.status === 401) {
        router.replace("/login?next=/opname");
        return;
      }
      if (!response.ok) {
        throw new Error(body.issues?.[0]?.message ?? body.message ?? "Opname gagal disimpan.");
      }

      setResult(body);
      setMessage({
        type: "success",
        text:
          body.adjustments && body.adjustments.length > 0
            ? `${body.adjustments.length} transaksi ADJUSTMENT dibuat. Selisih dompet sekarang Rp0.`
            : "Tidak ada selisih. Sesi opname tetap dicatat di audit log.",
      });
      setReason("");
      setDrafts(
        Object.fromEntries(
          wallets.map((wallet) => [wallet.holderName, { physical: "", bank: "", notes: "" }]),
        ),
      );
      router.refresh();
    } catch (error) {
      setMessage({
        type: "error",
        text: error instanceof Error ? error.message : "Opname gagal disimpan.",
      });
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        {rows.map(({ wallet, draft, actual, difference }) => (
          <section key={wallet.id} className="rounded-2xl border border-zinc-200 bg-white p-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-zinc-950">{wallet.holderName}</h2>
                <p className="text-xs text-zinc-500">Dompet {wallet.channel}</p>
              </div>
              <span className="rounded-full bg-zinc-100 px-2.5 py-1 text-xs font-medium text-zinc-600">
                Sistem: <span className="tabular-nums">{formatRupiah(wallet.balance)}</span>
              </span>
            </div>

            <div className="mt-4 grid gap-3">
              <label className="text-xs font-medium text-zinc-600">
                Saldo fisik (cash)
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={draft.physical}
                  onChange={(event) => update(wallet.holderName, { physical: event.target.value })}
                  placeholder="0"
                  className="mt-1 w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm text-zinc-900 outline-none focus:border-emerald-500 tabular-nums"
                />
              </label>
              <label className="text-xs font-medium text-zinc-600">
                Saldo rekening aktual
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={draft.bank}
                  onChange={(event) => update(wallet.holderName, { bank: event.target.value })}
                  placeholder="0"
                  className="mt-1 w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm text-zinc-900 outline-none focus:border-emerald-500 tabular-nums"
                />
              </label>
              <label className="text-xs font-medium text-zinc-600">
                Catatan dompet (opsional)
                <input
                  value={draft.notes}
                  onChange={(event) => update(wallet.holderName, { notes: event.target.value })}
                  placeholder="Alasan spesifik dompet ini"
                  className="mt-1 w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm text-zinc-900 outline-none focus:border-emerald-500"
                />
              </label>
            </div>

            <div className="mt-4 space-y-1 border-t border-zinc-100 pt-3 text-xs">
              <div className="flex justify-between text-zinc-500">
                <span>Saldo aktual</span>
                <span className="font-medium text-zinc-900 tabular-nums">
                  {formatRupiah(actual)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-500">Selisih</span>
                <span
                  className={`font-semibold tabular-nums ${
                    difference === 0
                      ? "text-emerald-600"
                      : difference > 0
                        ? "text-amber-700"
                        : "text-red-600"
                  }`}
                >
                  {formatRupiah(difference)}
                </span>
              </div>
            </div>
          </section>
        ))}
      </div>

      <section className="rounded-2xl border border-zinc-200 bg-white p-5">
        <label className="text-xs font-medium text-zinc-600">
          Alasan opname (dipakai bila catatan dompet kosong)
          <textarea
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            rows={3}
            placeholder="Contoh: Rekonsiliasi kas akhir kegiatan"
            className="mt-1 w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm text-zinc-900 outline-none focus:border-emerald-500"
          />
        </label>

        <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs leading-5 text-zinc-500">
            Satu sesi menghasilkan 1 log OPNAME_SESSION. Setiap dompet berselisih menghasilkan 1
            ADJUSTMENT + 1 log TRANSACTION.
          </p>
          <button
            type="submit"
            disabled={pending}
            className="rounded-xl bg-zinc-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-zinc-800 disabled:opacity-50"
          >
            {pending ? "Menyimpan…" : "Simpan opname"}
          </button>
        </div>
      </section>

      {message ? (
        <p
          className={`rounded-lg px-3 py-2 text-xs ${
            message.type === "success" ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"
          }`}
        >
          {message.text}
        </p>
      ) : null}

      {result?.wallets ? (
        <section className="rounded-2xl border border-zinc-200 bg-white p-5">
          <h2 className="text-sm font-semibold text-zinc-950">Ringkasan sesi opname</h2>
          <p className="mt-1 text-xs text-zinc-500">ID sesi: {result.sessionId}</p>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {Object.entries(result.wallets).map(([holder, summary]) => (
              <div key={holder} className="rounded-xl bg-zinc-50 px-4 py-3 text-xs">
                <p className="font-semibold text-zinc-900">{holder}</p>
                <p className="mt-1 text-zinc-500">
                  Sistem {formatRupiah(summary.systemBalance)} → aktual{" "}
                  {formatRupiah(summary.actualAmount)}
                </p>
                <p className="mt-1 font-medium text-zinc-900 tabular-nums">
                  Selisih {formatRupiah(summary.difference)}
                </p>
              </div>
            ))}
          </div>
        </section>
      ) : null}
    </form>
  );
}
