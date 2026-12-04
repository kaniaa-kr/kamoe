"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, type ChangeEvent, type FormEvent } from "react";
import { DIVISIONS } from "@/lib/constants";
import { todayInJakarta } from "@/lib/dates";
import { formatRupiah } from "@/lib/format";
import { compressReceiptImage } from "@/lib/images/compress-image";

export type WalletView = {
  id: string;
  holderName: string;
  channel: string;
};

export type BudgetItemView = {
  id: string;
  division: string;
  itemName: string;
  totalBudget: number;
};

export type TransactionItemView = {
  id: string;
  description: string;
  qty: number;
  unit: string;
  unitPrice: number;
  subtotal: number;
  budgetItemId: string | null;
};

export type TransactionView = {
  id: string;
  transactionDate: string;
  eventDay: string;
  type: "DEBET" | "KREDIT" | "ADJUSTMENT";
  division: string;
  walletId: string;
  receiptCode: string | null;
  totalAmount: number;
  notes: string | null;
  receiptImageUrls: string[];
  updatedAt: string;
  items: TransactionItemView[];
};

type Props = {
  wallets: WalletView[];
  budgetItems: BudgetItemView[];
  initialTransactions: TransactionView[];
  activePhaseCode: string;
};

type ItemDraft = {
  key: string;
  description: string;
  qty: string;
  unit: string;
  unitPrice: string;
  budgetItemId: string;
};

type Message = { type: "success" | "error" | "warning"; text: string };

function newItem(): ItemDraft {
  return {
    key: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    description: "",
    qty: "1",
    unit: "Buah",
    unitPrice: "",
    budgetItemId: "",
  };
}

function toNumber(value: string): number {
  return Number(value);
}

function draftFromTransaction(transaction: TransactionView): ItemDraft[] {
  return transaction.items.map((item) => ({
    key: item.id,
    description: item.description,
    qty: String(item.qty),
    unit: item.unit,
    unitPrice: String(item.unitPrice),
    budgetItemId: item.budgetItemId ?? "",
  }));
}

export function TransactionsClient({
  wallets,
  budgetItems,
  initialTransactions,
  activePhaseCode,
}: Props) {
  const router = useRouter();
  const [type, setType] = useState<"KREDIT" | "DEBET">("KREDIT");
  const [transactionDate, setTransactionDate] = useState(todayInJakarta());
  const [walletId, setWalletId] = useState(wallets[0]?.id ?? "");
  const [division, setDivision] = useState<string>(DIVISIONS[0]);
  const [notes, setNotes] = useState("");
  const [manualReceiptCode, setManualReceiptCode] = useState(false);
  const [receiptCode, setReceiptCode] = useState("");
  const [items, setItems] = useState<ItemDraft[]>([newItem()]);
  const [files, setFiles] = useState<File[]>([]);
  const [editing, setEditing] = useState<TransactionView | null>(null);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);

  const isKredit = type === "KREDIT";
  const lockedReceiptCode = Boolean(editing?.receiptCode);
  const budgetOptions = useMemo(
    () => budgetItems.filter((item) => item.division === division),
    [budgetItems, division],
  );

  const total = useMemo(
    () =>
      items.reduce((sum, item) => {
        const qty = toNumber(item.qty);
        const price = toNumber(item.unitPrice);
        if (!Number.isFinite(qty) || !Number.isFinite(price)) return sum;
        return sum + Math.round(qty * price);
      }, 0),
    [items],
  );

  function resetForm() {
    setEditing(null);
    setType("KREDIT");
    setTransactionDate(todayInJakarta());
    setWalletId(wallets[0]?.id ?? "");
    setDivision(DIVISIONS[0]);
    setNotes("");
    setManualReceiptCode(false);
    setReceiptCode("");
    setItems([newItem()]);
    setFiles([]);
    setMessage(null);
  }

  function startEdit(transaction: TransactionView) {
    setEditing(transaction);
    setType(transaction.type === "DEBET" ? "DEBET" : "KREDIT");
    setTransactionDate(transaction.transactionDate);
    setWalletId(transaction.walletId);
    setDivision(transaction.division);
    setNotes(transaction.notes ?? "");
    setManualReceiptCode(false);
    setReceiptCode(transaction.receiptCode ?? "");
    setItems(draftFromTransaction(transaction));
    setFiles([]);
    setMessage(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function updateItem(key: string, patch: Partial<ItemDraft>) {
    setItems((current) => current.map((item) => (item.key === key ? { ...item, ...patch } : item)));
  }

  function removeItem(key: string) {
    setItems((current) =>
      current.length === 1 ? current : current.filter((item) => item.key !== key),
    );
  }

  function handleFiles(event: ChangeEvent<HTMLInputElement>) {
    setFiles(Array.from(event.target.files ?? []));
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    setMessage(null);

    if (!walletId) {
      setMessage({ type: "error", text: "Pilih dompet Muni atau Riri." });
      return;
    }
    if (items.some((item) => !item.description.trim())) {
      setMessage({ type: "error", text: "Deskripsi setiap item wajib diisi." });
      return;
    }
    if (items.some((item) => !(toNumber(item.qty) > 0))) {
      setMessage({ type: "error", text: "Qty setiap item harus lebih besar dari 0." });
      return;
    }
    if (items.some((item) => !Number.isInteger(toNumber(item.unitPrice)))) {
      setMessage({ type: "error", text: "Harga satuan harus bilangan bulat Rupiah." });
      return;
    }

    const payload = {
      type,
      transactionDate,
      division: isKredit ? division : undefined,
      walletId,
      notes: notes.trim() || undefined,
      manualReceiptCode: isKredit ? manualReceiptCode : false,
      receiptCode: manualReceiptCode ? receiptCode.trim() : undefined,
      items: items.map((item) => ({
        description: item.description.trim(),
        qty: toNumber(item.qty),
        unit: item.unit.trim() || "Buah",
        unitPrice: toNumber(item.unitPrice),
        budgetItemId: isKredit && item.budgetItemId ? item.budgetItemId : null,
      })),
      ...(editing ? { updatedAt: editing.updatedAt } : {}),
    };

    setPending(true);
    try {
      const form = new FormData();
      form.append("data", JSON.stringify(payload));
      if (files.length > 0) {
        const compressed = await Promise.all(files.map((file) => compressReceiptImage(file)));
        compressed.forEach((file) => form.append("receipts", file));
      }

      const response = await fetch(
        editing ? `/api/transactions/${editing.id}` : "/api/transactions",
        { method: editing ? "PATCH" : "POST", body: form },
      );
      const body = (await response.json().catch(() => ({}))) as {
        message?: string;
        uploadWarning?: string;
        issues?: { message: string }[];
      };

      if (response.status === 401) {
        router.replace("/login?next=/transactions");
        return;
      }
      if (!response.ok) {
        const issue = body.issues?.[0]?.message;
        throw new Error(issue ?? body.message ?? "Transaksi gagal disimpan.");
      }

      setMessage({
        type: body.uploadWarning ? "warning" : "success",
        text: body.uploadWarning
          ? `Transaksi tersimpan. ${body.uploadWarning}`
          : editing
            ? "Transaksi berhasil diperbarui."
            : "Transaksi berhasil disimpan.",
      });
      resetForm();
      router.refresh();
    } catch (error) {
      setMessage({
        type: "error",
        text: error instanceof Error ? error.message : "Transaksi gagal disimpan.",
      });
    } finally {
      setPending(false);
    }
  }

  async function handleDelete(transaction: TransactionView) {
    if (
      !window.confirm(`Hapus transaksi ${transaction.receiptCode ?? transaction.id.slice(0, 8)}?`)
    ) {
      return;
    }
    setPending(true);
    setMessage(null);
    try {
      const response = await fetch(`/api/transactions/${transaction.id}`, { method: "DELETE" });
      const body = (await response.json().catch(() => ({}))) as { message?: string };
      if (response.status === 401) {
        router.replace("/login?next=/transactions");
        return;
      }
      if (!response.ok) throw new Error(body.message ?? "Transaksi gagal dihapus.");
      setMessage({
        type: "success",
        text: "Transaksi dihapus (soft-delete). Nomor nota lama tidak digeser.",
      });
      if (editing?.id === transaction.id) resetForm();
      router.refresh();
    } catch (error) {
      setMessage({
        type: "error",
        text: error instanceof Error ? error.message : "Transaksi gagal dihapus.",
      });
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[1.05fr_1fr] lg:items-start">
      <form
        onSubmit={handleSubmit}
        className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm"
      >
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-zinc-950">
              {editing ? "Edit transaksi" : "Transaksi baru"}
            </h2>
            <p className="mt-1 text-xs text-zinc-500">
              Fase aktif {activePhaseCode}. Subtotal dan total dihitung ulang di server.
            </p>
          </div>
          {editing ? (
            <button
              type="button"
              onClick={resetForm}
              className="rounded-lg border border-zinc-200 px-2.5 py-1.5 text-xs font-medium text-zinc-600 hover:border-zinc-300 hover:text-zinc-900"
            >
              Batal edit
            </button>
          ) : null}
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2 rounded-xl bg-zinc-100 p-1">
          {(["KREDIT", "DEBET"] as const).map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => {
                setType(option);
                if (option === "DEBET") setManualReceiptCode(false);
              }}
              className={`rounded-lg px-3 py-2 text-xs font-semibold transition ${
                type === option ? "bg-white text-zinc-950 shadow-sm" : "text-zinc-500"
              }`}
            >
              {option === "KREDIT" ? "KREDIT · Pengeluaran" : "DEBET · Pemasukan"}
            </button>
          ))}
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="text-xs font-medium text-zinc-600">
            Tanggal
            <input
              type="date"
              value={transactionDate}
              onChange={(event) => setTransactionDate(event.target.value)}
              required
              className="mt-1 w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm text-zinc-900 outline-none focus:border-emerald-500"
            />
          </label>

          <label className="text-xs font-medium text-zinc-600">
            Dompet
            <select
              value={walletId}
              onChange={(event) => setWalletId(event.target.value)}
              required
              className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-emerald-500"
            >
              {wallets.map((wallet) => (
                <option key={wallet.id} value={wallet.id}>
                  {wallet.holderName} · {wallet.channel}
                </option>
              ))}
            </select>
          </label>

          <label className="text-xs font-medium text-zinc-600">
            Bidang
            {isKredit ? (
              <select
                value={division}
                onChange={(event) => {
                  setDivision(event.target.value);
                  setItems((current) => current.map((item) => ({ ...item, budgetItemId: "" })));
                }}
                className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-emerald-500"
              >
                {DIVISIONS.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            ) : (
              <input
                value="Bendahara"
                readOnly
                className="mt-1 w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-sm text-zinc-500"
              />
            )}
          </label>

          <label className="text-xs font-medium text-zinc-600">
            Catatan
            <input
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="Opsional"
              className="mt-1 w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm text-zinc-900 outline-none focus:border-emerald-500"
            />
          </label>
        </div>

        {isKredit ? (
          <div className="mt-4 rounded-xl border border-zinc-200 p-3">
            <label className="flex items-start gap-2 text-xs font-medium text-zinc-700">
              <input
                type="checkbox"
                checked={manualReceiptCode || lockedReceiptCode}
                disabled={lockedReceiptCode}
                onChange={(event) => {
                  setManualReceiptCode(event.target.checked);
                  if (!event.target.checked) setReceiptCode("");
                }}
                className="mt-0.5"
              />
              <span>
                Input Nomor Nota Manual
                <span className="block text-[11px] font-normal text-zinc-500">
                  {lockedReceiptCode
                    ? "Nomor nota yang sudah tersimpan bersifat immutable."
                    : "Aktifkan untuk mengisi nomor nota sendiri; nonaktif berarti otomatis."}
                </span>
              </span>
            </label>
            {manualReceiptCode || lockedReceiptCode ? (
              <input
                value={receiptCode}
                onChange={(event) => setReceiptCode(event.target.value)}
                readOnly={lockedReceiptCode}
                placeholder="Contoh: Nota Konsumsi 3.12"
                className={`mt-2 w-full rounded-lg border px-3 py-2 text-sm outline-none ${
                  lockedReceiptCode
                    ? "border-zinc-200 bg-zinc-50 text-zinc-500"
                    : "border-zinc-200 text-zinc-900 focus:border-emerald-500"
                }`}
              />
            ) : (
              <p className="mt-2 text-[11px] text-zinc-500">
                Nomor nota dibuat otomatis dengan format Nota [Bidang] [Fase].[Urutan].
              </p>
            )}
          </div>
        ) : null}

        <div className="mt-5">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-zinc-500">
              Baris item
            </h3>
            <button
              type="button"
              onClick={() => setItems((current) => [...current, newItem()])}
              className="rounded-lg border border-zinc-200 px-2.5 py-1 text-xs font-medium text-zinc-600 hover:border-zinc-300 hover:text-zinc-900"
            >
              + Tambah item
            </button>
          </div>

          <div className="mt-2 space-y-3">
            {items.map((item, index) => (
              <div key={item.key} className="rounded-xl border border-zinc-200 bg-zinc-50/60 p-3">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-zinc-600">Item {index + 1}</p>
                  <button
                    type="button"
                    onClick={() => removeItem(item.key)}
                    disabled={items.length === 1}
                    className="text-xs font-medium text-red-600 disabled:text-zinc-300"
                  >
                    Hapus
                  </button>
                </div>

                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  <label className="text-xs text-zinc-600 sm:col-span-2">
                    Deskripsi
                    <input
                      value={item.description}
                      onChange={(event) =>
                        updateItem(item.key, { description: event.target.value })
                      }
                      required
                      className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-emerald-500"
                    />
                  </label>

                  <label className="text-xs text-zinc-600">
                    Qty
                    <input
                      type="number"
                      min="0.01"
                      step="0.01"
                      value={item.qty}
                      onChange={(event) => updateItem(item.key, { qty: event.target.value })}
                      required
                      className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-emerald-500 tabular-nums"
                    />
                  </label>

                  <label className="text-xs text-zinc-600">
                    Satuan
                    <input
                      value={item.unit}
                      onChange={(event) => updateItem(item.key, { unit: event.target.value })}
                      className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-emerald-500"
                    />
                  </label>

                  <label className="text-xs text-zinc-600">
                    Harga satuan
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={item.unitPrice}
                      onChange={(event) => updateItem(item.key, { unitPrice: event.target.value })}
                      required
                      className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-emerald-500 tabular-nums"
                    />
                  </label>

                  {isKredit ? (
                    <label className="text-xs text-zinc-600">
                      Tautan Dana Aman
                      <select
                        value={item.budgetItemId}
                        onChange={(event) =>
                          updateItem(item.key, { budgetItemId: event.target.value })
                        }
                        className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-emerald-500"
                      >
                        <option value="">Tanpa tautan pagu</option>
                        {budgetOptions.map((budget) => (
                          <option key={budget.id} value={budget.id}>
                            {budget.itemName} · {formatRupiah(budget.totalBudget)}
                          </option>
                        ))}
                      </select>
                    </label>
                  ) : null}
                </div>

                <p className="mt-2 text-right text-xs text-zinc-500">
                  Subtotal item:{" "}
                  <span className="font-semibold text-zinc-900 tabular-nums">
                    {formatRupiah(
                      Number.isFinite(toNumber(item.qty)) &&
                        Number.isFinite(toNumber(item.unitPrice))
                        ? Math.round(toNumber(item.qty) * toNumber(item.unitPrice))
                        : 0,
                    )}
                  </span>
                </p>
              </div>
            ))}
          </div>
        </div>

        <label className="mt-4 block text-xs font-medium text-zinc-600">
          Foto bukti (opsional, dikompres &lt; 300 KB)
          <input
            type="file"
            accept="image/*"
            multiple
            onChange={handleFiles}
            className="mt-1 block w-full text-xs text-zinc-500 file:mr-3 file:rounded-lg file:border-0 file:bg-zinc-100 file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-zinc-700"
          />
        </label>
        {files.length > 0 ? (
          <p className="mt-1 text-[11px] text-zinc-500">{files.length} berkas dipilih.</p>
        ) : null}

        <div className="mt-5 flex items-center justify-between border-t border-zinc-100 pt-4">
          <div>
            <p className="text-xs text-zinc-500">Total server-side</p>
            <p className="text-xl font-semibold text-zinc-950 tabular-nums">
              {formatRupiah(total)}
            </p>
          </div>
          <button
            type="submit"
            disabled={pending}
            className="rounded-xl bg-zinc-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-zinc-800 disabled:opacity-50"
          >
            {pending ? "Menyimpan…" : editing ? "Simpan perubahan" : "Simpan transaksi"}
          </button>
        </div>

        {message ? (
          <p
            className={`mt-3 rounded-lg px-3 py-2 text-xs ${
              message.type === "success"
                ? "bg-emerald-50 text-emerald-700"
                : message.type === "warning"
                  ? "bg-amber-50 text-amber-800"
                  : "bg-red-50 text-red-700"
            }`}
          >
            {message.text}
          </p>
        ) : null}
      </form>

      <section>
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-zinc-950">Transaksi aktif</h2>
          <span className="text-xs text-zinc-500">{initialTransactions.length} transaksi</span>
        </div>

        <div className="mt-3 space-y-2">
          {initialTransactions.length === 0 ? (
            <p className="rounded-xl border border-dashed border-zinc-300 bg-white px-4 py-8 text-center text-xs text-zinc-500">
              Belum ada transaksi aktif.
            </p>
          ) : (
            initialTransactions.map((transaction) => {
              const badge =
                transaction.type === "KREDIT"
                  ? "bg-red-50 text-red-700 ring-red-200"
                  : transaction.type === "DEBET"
                    ? "bg-emerald-50 text-emerald-700 ring-emerald-200"
                    : "bg-indigo-50 text-indigo-700 ring-indigo-200";
              return (
                <article
                  key={transaction.id}
                  className="rounded-xl border border-zinc-200 bg-white p-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1 ${badge}`}
                        >
                          {transaction.type}
                        </span>
                        <span className="text-xs text-zinc-500">{transaction.division}</span>
                        <span className="text-xs text-zinc-400">·</span>
                        <span className="text-xs text-zinc-500">{transaction.transactionDate}</span>
                      </div>
                      <p className="mt-1 truncate text-sm font-medium text-zinc-900">
                        {transaction.receiptCode ?? "Tanpa nomor nota"}
                      </p>
                    </div>
                    <p className="shrink-0 text-sm font-semibold text-zinc-950 tabular-nums">
                      {formatRupiah(transaction.totalAmount)}
                    </p>
                  </div>

                  <ul className="mt-2 space-y-1">
                    {transaction.items.map((item) => (
                      <li
                        key={item.id}
                        className="flex justify-between gap-3 text-xs text-zinc-500"
                      >
                        <span className="truncate">
                          {item.qty} {item.unit} × {item.description}
                        </span>
                        <span className="shrink-0 tabular-nums">{formatRupiah(item.subtotal)}</span>
                      </li>
                    ))}
                  </ul>

                  {transaction.notes ? (
                    <p className="mt-2 rounded-lg bg-zinc-50 px-2.5 py-1.5 text-xs text-zinc-600">
                      {transaction.notes}
                    </p>
                  ) : null}

                  <div className="mt-3 flex items-center justify-between gap-2">
                    <span className="text-[11px] text-zinc-400">
                      {transaction.receiptImageUrls.length} bukti foto
                    </span>
                    {transaction.type !== "ADJUSTMENT" ? (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => startEdit(transaction)}
                          className="rounded-lg border border-zinc-200 px-2.5 py-1 text-xs font-medium text-zinc-600 hover:border-zinc-300 hover:text-zinc-900"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(transaction)}
                          disabled={pending}
                          className="rounded-lg border border-red-200 px-2.5 py-1 text-xs font-medium text-red-600 hover:bg-red-50 disabled:opacity-50"
                        >
                          Hapus
                        </button>
                      </div>
                    ) : (
                      <span className="text-[11px] text-zinc-400">Dibuat via Opname</span>
                    )}
                  </div>
                </article>
              );
            })
          )}
        </div>
      </section>
    </div>
  );
}
