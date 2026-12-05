"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import {
  ChevronDown,
  MoreHorizontal,
  Pencil,
  Plus,
  ReceiptText,
  Search,
  Trash2,
} from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { FloatingAdd } from "@/components/floating-add";
import { MoneyText } from "@/components/money-text";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { WalletTransferList, WalletTransferModal } from "@/components/wallet-transfer-modal";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Select } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { DIVISIONS } from "@/lib/constants";
import { todayInJakarta } from "@/lib/dates";
import { formatDigits, formatRupiah } from "@/lib/format";
import { compressReceiptImage } from "@/lib/images/compress-image";
import { cn } from "@/lib/utils";
import type { WalletBalance } from "@/lib/wallets/balance";
import type { WalletTransferView } from "@/lib/wallets/transfers";
import { HelpDrawer } from "@/components/help-drawer";

export type WalletView = WalletBalance;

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
  walletTransfers: WalletTransferView[];
  budgetItems: BudgetItemView[];
  initialTransactions: TransactionView[];
  initialFormOpen?: boolean;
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
type Filter = "ALL" | "KREDIT" | "DEBET";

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

function descriptionOf(transaction: TransactionView): string {
  const first = transaction.items[0]?.description ?? transaction.notes ?? "Tanpa keterangan";
  const extra = transaction.items.length > 1 ? ` +${transaction.items.length - 1} item` : "";
  return `${first}${extra}`;
}

function typeLabel(type: TransactionView["type"]): string {
  if (type === "DEBET") return "Pemasukan";
  if (type === "KREDIT") return "Pengeluaran";
  return "Penyesuaian";
}

const dateFormatter = new Intl.DateTimeFormat("id-ID", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

function formatDate(isoDate: string): string {
  const parsed = new Date(`${isoDate}T00:00:00Z`);
  return Number.isNaN(parsed.getTime()) ? isoDate : dateFormatter.format(parsed);
}

function walletLabel(wallet: WalletView): string {
  return `Kas ${wallet.holderName} (${wallet.channel.toLowerCase() === "cash" ? "tunai" : wallet.channel.toLowerCase()})`;
}

export function TransactionsClient({
  wallets,
  walletTransfers,
  budgetItems,
  initialTransactions,
  initialFormOpen = false,
}: Props) {
  const router = useRouter();
  const { toast } = useToast();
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
  const [formOpen, setFormOpen] = useState(initialFormOpen);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<TransactionView | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [filter, setFilter] = useState<Filter>("ALL");
  const [query, setQuery] = useState("");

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

  const visibleTransactions = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return initialTransactions.filter((transaction) => {
      if (filter !== "ALL" && transaction.type !== filter) return false;
      if (!normalized) return true;
      const haystack = [
        transaction.receiptCode ?? "",
        transaction.division,
        transaction.notes ?? "",
        transaction.transactionDate,
        ...transaction.items.map((item) => item.description),
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(normalized);
    });
  }, [initialTransactions, filter, query]);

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

  function openNewForm() {
    resetForm();
    setFormOpen(true);
  }

  function closeForm() {
    if (pending) return;
    resetForm();
    setFormOpen(false);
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
    setFormOpen(true);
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
      setMessage({ type: "error", text: "Pilih kantong kas." });
      return;
    }
    if (items.some((item) => !item.description.trim())) {
      setMessage({ type: "error", text: "Keterangan setiap item wajib diisi." });
      return;
    }
    if (items.some((item) => !(toNumber(item.qty) > 0))) {
      setMessage({ type: "error", text: "Jumlah setiap item harus lebih dari 0." });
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
        throw new Error(issue ?? body.message ?? "Transaksi gagal disimpan. Coba lagi.");
      }

      toast(
        body.uploadWarning
          ? `Transaksi tersimpan. ${body.uploadWarning}`
          : editing
            ? "Perubahan tersimpan."
            : "Transaksi tersimpan.",
        body.uploadWarning ? "info" : "success",
      );
      resetForm();
      setFormOpen(false);
      router.refresh();
    } catch (error) {
      const text = error instanceof Error ? error.message : "Transaksi gagal disimpan. Coba lagi.";
      setMessage({ type: "error", text });
      toast(text, "error");
    } finally {
      setPending(false);
    }
  }

  async function confirmDelete() {
    const target = deleteTarget;
    if (!target || deleting) return;
    setDeleting(true);
    try {
      const response = await fetch(`/api/transactions/${target.id}`, { method: "DELETE" });
      const body = (await response.json().catch(() => ({}))) as { message?: string };
      if (response.status === 401) {
        router.replace("/login?next=/transactions");
        return;
      }
      if (!response.ok) throw new Error(body.message ?? "Transaksi gagal dihapus. Coba lagi.");

      toast("Transaksi dihapus. Riwayat tetap tersimpan.");
      setDeleteTarget(null);
      if (editing?.id === target.id) {
        resetForm();
        setFormOpen(false);
      }
      router.refresh();
    } catch (error) {
      toast(error instanceof Error ? error.message : "Transaksi gagal dihapus.", "error");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div>
      <PageHeader
        title="Transaksi"
        description="Catat pemasukan dan pengeluaran kas PARTISI 2026."
        help={
          <HelpDrawer
            title="Cara pakai Transaksi"
            steps={[
              "Tekan Tambah transaksi untuk mencatat uang masuk (Pemasukan) atau uang keluar (Pengeluaran).",
              "Pilih bidang dan, untuk pengeluaran, pilih anggaran yang dipakai agar sisa anggaran ikut berkurang.",
              "Foto nota bisa dilampirkan. Foto dikompres otomatis dan dinamai sesuai nomor nota saat Unduh bukti nota.",
              "Salah catat? Tekan titik tiga di baris transaksi lalu Edit atau Hapus.",
            ]}
          />
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <WalletTransferModal wallets={wallets} nextPath="/transactions" />
            <span className="hidden sm:block">
              <Button onClick={openNewForm}>
                <Plus className="size-4" aria-hidden />
                Tambah transaksi
              </Button>
            </span>
          </div>
        }
      />

      {walletTransfers.length > 0 ? (
        <div className="mb-5">
          <WalletTransferList transfers={walletTransfers} nextPath="/transactions" />
        </div>
      ) : null}

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Chip active={filter === "ALL"} onClick={() => setFilter("ALL")}>
          Semua
        </Chip>
        <Chip active={filter === "KREDIT"} onClick={() => setFilter("KREDIT")}>
          Pengeluaran
        </Chip>
        <Chip active={filter === "DEBET"} onClick={() => setFilter("DEBET")}>
          Pemasukan
        </Chip>
        <div className="relative w-full sm:ml-auto sm:w-72">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted"
            aria-hidden
          />
          <Input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Cari keterangan atau nomor nota"
            aria-label="Cari transaksi"
            className="pl-9"
          />
        </div>
      </div>

      <p className="mb-3 px-1 text-sm text-muted">{visibleTransactions.length} transaksi</p>

      {visibleTransactions.length === 0 ? (
        initialTransactions.length === 0 ? (
          <EmptyState
            icon={<ReceiptIcon />}
            title="Belum ada transaksi"
            description="Tambah transaksi pertama untuk mulai mencatat uang kas."
            action={
              <Button onClick={openNewForm}>
                <Plus className="size-4" aria-hidden />
                Tambah transaksi
              </Button>
            }
          />
        ) : (
          <EmptyState
            icon={<Search className="size-5" aria-hidden />}
            title="Tidak ada transaksi yang cocok"
            description="Ubah kata pencarian atau pilih filter lain."
            action={
              <Button
                variant="secondary"
                onClick={() => {
                  setQuery("");
                  setFilter("ALL");
                }}
              >
                Tampilkan semua transaksi
              </Button>
            }
          />
        )
      ) : (
        <>
          <div className="hidden overflow-hidden rounded-card border border-line bg-surface lg:block">
            <table className="w-full text-left text-sm">
              <thead className="bg-canvas text-muted">
                <tr>
                  <th className="px-4 py-3 font-medium">Tanggal</th>
                  <th className="px-4 py-3 font-medium">Keterangan</th>
                  <th className="px-4 py-3 font-medium">Bidang</th>
                  <th className="px-4 py-3 font-medium">Nomor nota</th>
                  <th className="px-4 py-3 text-right font-medium">Jumlah</th>
                  <th className="px-2 py-3 text-right font-medium">
                    <span className="sr-only">Aksi</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {visibleTransactions.map((transaction) => (
                  <tr key={transaction.id} className="transition-colors hover:bg-canvas/60">
                    <td className="whitespace-nowrap px-4 py-3 text-muted tabular-nums">
                      {formatDate(transaction.transactionDate)}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-ink">{descriptionOf(transaction)}</p>
                      {transaction.notes ? (
                        <p className="truncate text-muted">{transaction.notes}</p>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 text-muted">{transaction.division}</td>
                    <td className="px-4 py-3">
                      <ReceiptCode transaction={transaction} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <TransactionAmount transaction={transaction} />
                    </td>
                    <td className="px-2 py-3 text-right">
                      <RowActions
                        transaction={transaction}
                        onEdit={() => startEdit(transaction)}
                        onDelete={() => setDeleteTarget(transaction)}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <ul className="space-y-2 lg:hidden">
            {visibleTransactions.map((transaction) => (
              <li
                key={transaction.id}
                className="rounded-card border border-line bg-surface px-4 py-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-medium text-ink">{descriptionOf(transaction)}</p>
                    <p className="mt-0.5 text-sm text-muted">
                      {formatDate(transaction.transactionDate)} · {typeLabel(transaction.type)} ·{" "}
                      {transaction.division}
                    </p>
                  </div>
                  <TransactionAmount transaction={transaction} className="text-base" />
                </div>
                <div className="mt-2 flex items-center justify-between gap-2">
                  <ReceiptCode transaction={transaction} />
                  <RowActions
                    transaction={transaction}
                    onEdit={() => startEdit(transaction)}
                    onDelete={() => setDeleteTarget(transaction)}
                  />
                </div>
              </li>
            ))}
          </ul>
        </>
      )}

      <Dialog
        open={formOpen}
        onClose={closeForm}
        title={editing ? "Edit transaksi" : "Transaksi baru"}
        description={editing ? "Perubahan dihitung ulang oleh server." : undefined}
        variant="drawer"
        dismissible={!pending}
        footer={
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-sm text-muted">Total</p>
              <p className="font-mono text-2xl font-semibold tabular-nums text-ink">
                {formatRupiah(total)}
              </p>
            </div>
            <div className="flex gap-2">
              <Button variant="secondary" onClick={closeForm} disabled={pending}>
                Batal
              </Button>
              <Button type="submit" form="transaction-form" disabled={pending}>
                {pending ? "Menyimpan…" : editing ? "Simpan perubahan" : "Simpan transaksi"}
              </Button>
            </div>
          </div>
        }
      >
        <form id="transaction-form" onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-2" role="group" aria-label="Jenis transaksi">
            {(["KREDIT", "DEBET"] as const).map((option) => {
              const active = type === option;
              return (
                <button
                  key={option}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    setType(option);
                    if (option === "DEBET") {
                      setManualReceiptCode(false);
                      setReceiptCode("");
                    }
                  }}
                  className={cn(
                    "h-12 rounded-control border text-sm font-semibold transition-colors",
                    active
                      ? option === "KREDIT"
                        ? "border-danger/25 bg-danger-soft text-danger"
                        : "border-success/25 bg-success-soft text-success"
                      : "border-line bg-surface text-muted hover:text-ink",
                  )}
                >
                  {option === "KREDIT" ? "Pengeluaran" : "Pemasukan"}
                </button>
              );
            })}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Tanggal" htmlFor="transaction-date">
              <Input
                id="transaction-date"
                type="date"
                value={transactionDate}
                onChange={(event) => setTransactionDate(event.target.value)}
                required
              />
            </Field>

            <Field label="Pemegang kas" htmlFor="transaction-wallet">
              <Select
                id="transaction-wallet"
                value={walletId}
                onChange={(event) => setWalletId(event.target.value)}
                required
              >
                {wallets.map((wallet) => (
                  <option key={wallet.id} value={wallet.id}>
                    {walletLabel(wallet)}
                  </option>
                ))}
              </Select>
            </Field>

            <Field label="Bidang" htmlFor="transaction-division">
              {isKredit ? (
                <Select
                  id="transaction-division"
                  value={division}
                  onChange={(event) => {
                    setDivision(event.target.value);
                    setItems((current) => current.map((item) => ({ ...item, budgetItemId: "" })));
                  }}
                >
                  {DIVISIONS.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </Select>
              ) : (
                <Input id="transaction-division" value="Bendahara" readOnly />
              )}
            </Field>
          </div>

          <details className="group rounded-control border border-line">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-3 text-sm font-semibold text-ink">
              Opsi lain
              <ChevronDown
                className="size-4 text-muted transition-transform group-open:rotate-180"
                aria-hidden
              />
            </summary>
            <div className="space-y-3 border-t border-line px-3 py-3">
              <Field label="Catatan (opsional)" htmlFor="transaction-notes">
                <Input
                  id="transaction-notes"
                  value={notes}
                  onChange={(event) => setNotes(event.target.value)}
                  placeholder="Contoh: Belanja konsumsi hari pertama"
                />
              </Field>

              {isKredit ? (
                <div className="rounded-control bg-canvas px-3 py-3">
                  <label className="flex items-start gap-2 text-sm font-medium text-ink">
                    <input
                      type="checkbox"
                      checked={manualReceiptCode || lockedReceiptCode}
                      disabled={lockedReceiptCode}
                      onChange={(event) => {
                        setManualReceiptCode(event.target.checked);
                        if (!event.target.checked) setReceiptCode("");
                      }}
                      className="mt-0.5 size-4"
                    />
                    <span>
                      Isi nomor nota sendiri
                      <span className="mt-0.5 block text-sm font-normal text-muted">
                        {lockedReceiptCode
                          ? "Nomor nota yang sudah tersimpan tidak berubah."
                          : "Jika tidak diisi, nomor nota dibuat otomatis saat disimpan."}
                      </span>
                    </span>
                  </label>
                  {manualReceiptCode || lockedReceiptCode ? (
                    <Input
                      value={receiptCode}
                      onChange={(event) => setReceiptCode(event.target.value)}
                      readOnly={lockedReceiptCode}
                      placeholder="Contoh: Nota Konsumsi 3.12"
                      className="mt-2"
                    />
                  ) : null}
                </div>
              ) : null}

              <Field
                label="Foto bukti (opsional)"
                htmlFor="transaction-receipts"
                hint="Foto dikompres otomatis agar ringan."
              >
                <input
                  id="transaction-receipts"
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={handleFiles}
                  className="block w-full text-sm text-muted file:mr-3 file:rounded-control file:border-0 file:bg-canvas file:px-3 file:py-2 file:text-sm file:font-semibold file:text-ink"
                />
                {files.length > 0 ? (
                  <span className="block text-sm text-muted">{files.length} berkas dipilih.</span>
                ) : null}
                <p className="text-sm leading-5 text-muted">
                  Foto yang diunggah otomatis dikelompokkan dan dinamai sesuai nomor nota saat
                  Export ZIP Bukti.
                </p>
              </Field>
            </div>
          </details>

          <section>
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-ink">Rincian item</h3>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setItems((current) => [...current, newItem()])}
              >
                <Plus className="size-4" aria-hidden />
                Tambah item
              </Button>
            </div>

            <div className="mt-2 space-y-2">
              {items.map((item, index) => (
                <div key={item.key} className="rounded-control border border-line bg-canvas p-3">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-semibold text-muted">Item {index + 1}</p>
                    <button
                      type="button"
                      onClick={() => removeItem(item.key)}
                      disabled={items.length === 1}
                      aria-label={`Hapus item ${index + 1}`}
                      className="grid size-11 place-items-center rounded-control text-muted transition-colors hover:bg-surface hover:text-danger disabled:opacity-40"
                    >
                      <Trash2 className="size-4" aria-hidden />
                    </button>
                  </div>

                  <div className="mt-2 grid gap-2 sm:grid-cols-2">
                    <Field label="Keterangan" className="sm:col-span-2">
                      <Input
                        value={item.description}
                        onChange={(event) =>
                          updateItem(item.key, { description: event.target.value })
                        }
                        required
                      />
                    </Field>

                    <Field label="Jumlah">
                      <Input
                        type="number"
                        min="0.01"
                        step="0.01"
                        value={item.qty}
                        onChange={(event) => updateItem(item.key, { qty: event.target.value })}
                        required
                        className="tabular-nums"
                      />
                    </Field>

                    <Field label="Satuan">
                      <Input
                        value={item.unit}
                        onChange={(event) => updateItem(item.key, { unit: event.target.value })}
                      />
                    </Field>

                    <Field label="Harga satuan">
                      <div className="relative">
                        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted">
                          Rp
                        </span>
                        <Input
                          inputMode="numeric"
                          value={formatDigits(item.unitPrice)}
                          onChange={(event) =>
                            updateItem(item.key, {
                              unitPrice: event.target.value.replace(/\D/g, ""),
                            })
                          }
                          required
                          className="pl-9 text-right font-mono font-semibold tabular-nums"
                        />
                      </div>
                    </Field>

                    {isKredit ? (
                      <Field label="Masuk ke anggaran mana?" className="sm:col-span-2">
                        <Select
                          value={item.budgetItemId}
                          onChange={(event) =>
                            updateItem(item.key, { budgetItemId: event.target.value })
                          }
                        >
                          <option value="">Tanpa anggaran</option>
                          {budgetOptions.map((budget) => (
                            <option key={budget.id} value={budget.id}>
                              {budget.itemName} · {formatRupiah(budget.totalBudget)}
                            </option>
                          ))}
                        </Select>
                      </Field>
                    ) : null}
                  </div>

                  <p className="mt-2 text-right text-sm text-muted">
                    Subtotal{" "}
                    <span className="font-mono font-semibold tabular-nums text-ink">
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
          </section>

          {message ? (
            <p
              role="alert"
              className="rounded-control bg-danger-soft px-3 py-2 text-sm text-danger"
            >
              {message.text}
            </p>
          ) : null}
        </form>
      </Dialog>

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Hapus transaksi ini?"
        description="Data tetap tersimpan di riwayat. Nomor nota yang sudah ada tidak berubah."
        confirmLabel="Hapus transaksi"
        pending={deleting}
        onConfirm={confirmDelete}
        onClose={() => {
          if (!deleting) setDeleteTarget(null);
        }}
      />

      <FloatingAdd onClick={openNewForm} />
    </div>
  );
}

function ReceiptIcon() {
  return <ReceiptText className="size-5" aria-hidden />;
}

function ReceiptCode({ transaction }: { transaction: TransactionView }) {
  if (transaction.type === "ADJUSTMENT") {
    return <span className="text-sm text-muted">Dari cek kas</span>;
  }
  if (!transaction.receiptCode) {
    return <StatusBadge tone="neutral">Belum ada nomor nota</StatusBadge>;
  }
  return (
    <span className="font-mono text-sm font-medium tabular-nums text-ink">
      {transaction.receiptCode}
    </span>
  );
}

function TransactionAmount({
  transaction,
  className,
}: {
  transaction: TransactionView;
  className?: string;
}) {
  const value = transaction.type === "KREDIT" ? -transaction.totalAmount : transaction.totalAmount;
  return (
    <MoneyText
      value={value}
      signed={transaction.type !== "ADJUSTMENT"}
      tone={
        transaction.type === "DEBET"
          ? "positive"
          : transaction.type === "KREDIT"
            ? "negative"
            : "muted"
      }
      className={cn("shrink-0 whitespace-nowrap font-semibold", className)}
    />
  );
}

function RowActions({
  transaction,
  onEdit,
  onDelete,
}: {
  transaction: TransactionView;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const ref = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    function handlePointerDown(event: PointerEvent) {
      if (ref.current && !ref.current.contains(event.target as Node)) {
        ref.current.removeAttribute("open");
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") ref.current?.removeAttribute("open");
    }
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  if (transaction.type === "ADJUSTMENT") {
    return <span className="text-sm text-muted">Dibuat dari cek kas</span>;
  }

  function run(action: () => void) {
    ref.current?.removeAttribute("open");
    action();
  }

  return (
    <details ref={ref} className="relative inline-block text-left">
      <summary
        aria-label="Aksi transaksi"
        className="grid size-11 cursor-pointer list-none place-items-center rounded-control text-muted transition-colors hover:bg-canvas hover:text-ink [&::-webkit-details-marker]:hidden"
      >
        <MoreHorizontal className="size-5" aria-hidden />
      </summary>
      <div className="absolute right-0 top-full z-20 mt-1 w-40 overflow-hidden rounded-control border border-line bg-surface shadow-lg">
        <button
          type="button"
          onClick={() => run(onEdit)}
          className="flex h-11 w-full items-center gap-2 px-3 text-left text-sm font-medium text-ink transition-colors hover:bg-canvas"
        >
          <Pencil className="size-4 text-muted" aria-hidden />
          Edit
        </button>
        <button
          type="button"
          onClick={() => run(onDelete)}
          className="flex h-11 w-full items-center gap-2 px-3 text-left text-sm font-medium text-danger transition-colors hover:bg-danger-soft"
        >
          <Trash2 className="size-4" aria-hidden />
          Hapus
        </button>
      </div>
    </details>
  );
}
