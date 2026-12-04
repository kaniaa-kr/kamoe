"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, type ChangeEvent, type FormEvent } from "react";
import { todayInJakarta } from "@/lib/dates";
import { formatRupiah } from "@/lib/format";
import { compressReceiptImage } from "@/lib/images/compress-image";
import { buildArrearsReminder } from "@/lib/members/reminder";

type HtmStatus = "UNPAID" | "PARTIAL" | "PENDING_VERIFICATION" | "PAID";
type IuranType = "RABES_1" | "RABES_2" | "RATEK";

type MemberView = {
  id: string;
  name: string;
  role: string;
  division: string | null;
  htmStatus: HtmStatus;
  htmPaidAmount: number;
  htmPaidAt: string | null;
  htmPaymentMethod: string | null;
  htmReceiptNote: string | null;
  rabes1Paid: boolean;
  rabes2Paid: boolean;
  ratekPaid: boolean;
};

export type { MemberView };

type WalletView = {
  id: string;
  holderName: string;
  channel: string;
};

export type { WalletView };

type MembersClientProps = {
  initialMembers: MemberView[];
  wallets: WalletView[];
  htmAmount: number;
  iuranAmount: number;
};

type Message = {
  type: "success" | "error" | "warning";
  text: string;
};

type PaymentTarget = {
  member: MemberView;
  action: "PAY" | "CONFIRM";
};

type ApiResponse = {
  ok?: boolean;
  member?: MemberView;
  transaction?: unknown;
  uploadWarning?: string;
  error?: string;
  message?: string;
  issues?: { path: string; message: string }[];
};

const STATUS_META: Record<HtmStatus, { label: string; className: string }> = {
  UNPAID: { label: "Belum bayar", className: "bg-red-50 text-red-700 ring-red-200" },
  PARTIAL: { label: "Parsial", className: "bg-amber-50 text-amber-700 ring-amber-200" },
  PENDING_VERIFICATION: {
    label: "Menunggu verifikasi",
    className: "bg-yellow-50 text-yellow-800 ring-yellow-200",
  },
  PAID: { label: "Lunas", className: "bg-emerald-50 text-emerald-700 ring-emerald-200" },
};

const IURAN_ITEMS = [
  { key: "rabes1Paid", type: "RABES_1", label: "Rabes 1" },
  { key: "rabes2Paid", type: "RABES_2", label: "Rabes 2" },
  { key: "ratekPaid", type: "RATEK", label: "Ratek" },
] as const;

const STATUS_FILTERS = [
  { value: "ALL", label: "Semua status" },
  { value: "UNPAID", label: "UNPAID" },
  { value: "PARTIAL", label: "PARTIAL" },
  { value: "PENDING_VERIFICATION", label: "PENDING_VERIFICATION" },
  { value: "PAID", label: "PAID" },
] as const;

async function postMemberAction(
  path: string,
  form: FormData,
  onUnauthorized: () => void,
): Promise<ApiResponse & { member: MemberView }> {
  const response = await fetch(path, { method: "POST", body: form });
  const body = (await response.json().catch(() => ({}))) as ApiResponse;

  if (response.status === 401) {
    onUnauthorized();
    throw new Error("Sesi tidak valid. Silakan masuk kembali.");
  }
  if (!response.ok) {
    const issue = body.issues?.[0];
    throw new Error(
      issue
        ? `${body.message ?? "Data tidak valid"} (${issue.message})`
        : (body.message ?? "Permintaan gagal diproses."),
    );
  }
  if (!body.member) {
    throw new Error("Respons server tidak memuat data anggota terbaru.");
  }

  return body as ApiResponse & { member: MemberView };
}

async function copyToClipboard(text: string): Promise<void> {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }

  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  document.body.appendChild(textarea);
  textarea.select();
  const copied = document.execCommand("copy");
  document.body.removeChild(textarea);
  if (!copied) {
    throw new Error("Browser menolak akses clipboard. Salin teks secara manual.");
  }
}

function memberPatch(member: MemberView): MemberView {
  return {
    id: member.id,
    name: member.name,
    role: member.role,
    division: member.division,
    htmStatus: member.htmStatus,
    htmPaidAmount: member.htmPaidAmount,
    htmPaidAt: member.htmPaidAt,
    htmPaymentMethod: member.htmPaymentMethod,
    htmReceiptNote: member.htmReceiptNote,
    rabes1Paid: member.rabes1Paid,
    rabes2Paid: member.rabes2Paid,
    ratekPaid: member.ratekPaid,
  };
}

export function MembersClient({
  initialMembers,
  wallets,
  htmAmount,
  iuranAmount,
}: MembersClientProps) {
  const router = useRouter();
  const [members, setMembers] = useState(initialMembers);
  const [tab, setTab] = useState<"panitia" | "peserta">("panitia");
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<(typeof STATUS_FILTERS)[number]["value"]>("ALL");
  const [message, setMessage] = useState<Message | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [paymentTarget, setPaymentTarget] = useState<PaymentTarget | null>(null);
  const [resetTarget, setResetTarget] = useState<MemberView | null>(null);
  const [iuranWalletId, setIuranWalletId] = useState(wallets[0]?.id ?? "");
  const [iuranDate, setIuranDate] = useState(todayInJakarta());

  const panitiaCount = members.filter((member) => member.role === "panitia").length;
  const pesertaCount = members.filter((member) => member.role === "peserta").length;

  function goToLogin() {
    router.replace("/login?next=/members");
  }

  const visibleMembers = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    return members.filter((member) => {
      if (member.role !== tab) return false;
      if (statusFilter !== "ALL" && member.htmStatus !== statusFilter) return false;
      if (!normalizedQuery) return true;
      return (
        member.name.toLowerCase().includes(normalizedQuery) ||
        (member.division ?? "").toLowerCase().includes(normalizedQuery)
      );
    });
  }, [members, query, statusFilter, tab]);

  function updateMember(member: MemberView) {
    const patch = memberPatch(member);
    setMembers((previous) =>
      previous.map((item) => (item.id === patch.id ? { ...item, ...patch } : item)),
    );
  }

  async function handleToggleIuran(member: MemberView, paymentType: IuranType, enabled: boolean) {
    if (busyKey) return;
    const label = IURAN_ITEMS.find((item) => item.type === paymentType)?.label ?? paymentType;
    setBusyKey(`iuran:${member.id}:${paymentType}`);
    setMessage(null);

    try {
      const form = new FormData();
      form.set("paymentType", paymentType);
      form.set("enabled", String(enabled));
      form.set("transactionDate", iuranDate);
      if (enabled) {
        form.set("walletId", iuranWalletId);
        form.set("paymentMethod", "Cash");
      }

      const body = await postMemberAction(`/api/members/${member.id}/iuran`, form, goToLogin);
      updateMember(body.member);
      setMessage({
        type: "success",
        text: enabled
          ? `Iuran ${label} ${member.name} berhasil dicatat.`
          : `Iuran ${label} ${member.name} dibatalkan dan transaksi di-soft-delete.`,
      });
    } catch (error) {
      setMessage({
        type: "error",
        text: error instanceof Error ? error.message : "Toggle iuran gagal diproses.",
      });
    } finally {
      setBusyKey(null);
    }
  }

  async function handleCopyReminder() {
    try {
      const text = buildArrearsReminder(members, htmAmount);
      await copyToClipboard(text);
      setMessage({
        type: "success",
        text: "Daftar tunggakan disalin. Tempel langsung di WhatsApp.",
      });
    } catch (error) {
      setMessage({
        type: "error",
        text: error instanceof Error ? error.message : "Gagal menyalin daftar tunggakan.",
      });
    }
  }

  function handlePaymentSuccess(member: MemberView, warning?: string) {
    updateMember(member);
    setPaymentTarget(null);
    setMessage(
      warning
        ? { type: "warning", text: warning }
        : { type: "success", text: "Pembayaran HTM tersimpan dan cache anggota diperbarui." },
    );
  }

  function handleResetSuccess(member: MemberView) {
    updateMember(member);
    setResetTarget(null);
    setMessage({ type: "success", text: "Status anggota direset ke Belum Bayar." });
  }

  return (
    <div className="space-y-5">
      {message ? <MessagePanel message={message} onDismiss={() => setMessage(null)} /> : null}

      <section className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm sm:p-5">
        <div className="grid grid-cols-2 gap-2 rounded-xl bg-zinc-100 p-1">
          <TabButton
            active={tab === "panitia"}
            label="Panitia"
            count={panitiaCount}
            onClick={() => setTab("panitia")}
          />
          <TabButton
            active={tab === "peserta"}
            label="Peserta"
            count={pesertaCount}
            onClick={() => setTab("peserta")}
          />
        </div>

        <div className="mt-4 grid gap-2 sm:grid-cols-[1fr_auto_auto]">
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Cari nama atau bidang…"
            className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2.5 text-sm text-zinc-900 outline-none transition focus:border-zinc-900 focus:ring-2 focus:ring-zinc-900/10"
          />
          <select
            value={statusFilter}
            onChange={(event) =>
              setStatusFilter(event.target.value as (typeof STATUS_FILTERS)[number]["value"])
            }
            className="rounded-xl border border-zinc-300 bg-white px-3 py-2.5 text-sm text-zinc-900 outline-none transition focus:border-zinc-900 focus:ring-2 focus:ring-zinc-900/10"
          >
            {STATUS_FILTERS.map((filter) => (
              <option key={filter.value} value={filter.value}>
                {filter.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={handleCopyReminder}
            className="rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-800"
          >
            Copy Daftar Tunggakan
          </button>
        </div>

        <div className="mt-3 flex flex-col gap-2 rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-3 text-xs text-zinc-600 sm:flex-row sm:items-center sm:justify-between">
          <span className="font-medium text-zinc-700">Dompet &amp; tanggal untuk toggle iuran</span>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={iuranWalletId}
              onChange={(event) => setIuranWalletId(event.target.value)}
              className="rounded-lg border border-zinc-300 bg-white px-2 py-1.5 text-xs text-zinc-900"
            >
              {wallets.map((wallet) => (
                <option key={wallet.id} value={wallet.id}>
                  {wallet.holderName} · {wallet.channel}
                </option>
              ))}
            </select>
            <input
              type="date"
              value={iuranDate}
              onChange={(event) => setIuranDate(event.target.value)}
              className="rounded-lg border border-zinc-300 bg-white px-2 py-1.5 text-xs text-zinc-900"
            />
          </div>
        </div>
      </section>

      <div className="flex items-center justify-between px-1 text-xs text-zinc-500">
        <span>
          Menampilkan <span className="font-semibold text-zinc-800">{visibleMembers.length}</span>{" "}
          anggota
        </span>
        <span className="tabular-nums">
          Iuran per rapat {formatRupiah(iuranAmount)} · HTM {formatRupiah(htmAmount)}
        </span>
      </div>

      {visibleMembers.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-zinc-300 bg-white px-5 py-10 text-center text-sm text-zinc-500">
          Tidak ada anggota yang cocok dengan pencarian atau filter status.
        </p>
      ) : (
        <ul className="space-y-3">
          {visibleMembers.map((member) => (
            <MemberCard
              key={member.id}
              member={member}
              htmAmount={htmAmount}
              busyKey={busyKey}
              onPay={(target) => setPaymentTarget({ member: target, action: "PAY" })}
              onConfirm={(target) => setPaymentTarget({ member: target, action: "CONFIRM" })}
              onReset={(target) => setResetTarget(target)}
              onToggleIuran={handleToggleIuran}
            />
          ))}
        </ul>
      )}

      {paymentTarget ? (
        <HtmPaymentModal
          member={paymentTarget.member}
          action={paymentTarget.action}
          htmAmount={htmAmount}
          wallets={wallets}
          onClose={() => setPaymentTarget(null)}
          onSuccess={handlePaymentSuccess}
          onUnauthorized={goToLogin}
        />
      ) : null}

      {resetTarget ? (
        <ResetPendingModal
          member={resetTarget}
          onClose={() => setResetTarget(null)}
          onSuccess={handleResetSuccess}
          onUnauthorized={goToLogin}
        />
      ) : null}
    </div>
  );
}

function TabButton({
  active,
  label,
  count,
  onClick,
}: {
  active: boolean;
  label: string;
  count: number;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold transition ${
        active ? "bg-white text-zinc-950 shadow-sm" : "text-zinc-500 hover:text-zinc-800"
      }`}
    >
      {label}
      <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-xs tabular-nums text-zinc-600">
        {count}
      </span>
    </button>
  );
}

function MemberCard({
  member,
  htmAmount,
  busyKey,
  onPay,
  onConfirm,
  onReset,
  onToggleIuran,
}: {
  member: MemberView;
  htmAmount: number;
  busyKey: string | null;
  onPay: (member: MemberView) => void;
  onConfirm: (member: MemberView) => void;
  onReset: (member: MemberView) => void;
  onToggleIuran: (member: MemberView, paymentType: IuranType, enabled: boolean) => void;
}) {
  const status = STATUS_META[member.htmStatus];
  const remaining = Math.max(0, htmAmount - member.htmPaidAmount);
  const roleLabel = member.role === "panitia" ? "Panitia" : "Peserta";

  return (
    <li className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-base font-semibold tracking-tight text-zinc-950">
            {member.name}
          </p>
          <p className="mt-0.5 text-xs text-zinc-500">
            {roleLabel}
            {member.division ? ` · ${member.division}` : ""}
          </p>
        </div>
        <span
          className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold ring-1 ring-inset ${status.className}`}
        >
          {status.label}
        </span>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2">
        <div className="rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2">
          <p className="text-[11px] text-zinc-500">HTM dibayar</p>
          <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-zinc-950">
            {formatRupiah(member.htmPaidAmount)}
          </p>
        </div>
        <div className="rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2">
          <p className="text-[11px] text-zinc-500">Sisa HTM</p>
          <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-zinc-950">
            {formatRupiah(remaining)}
          </p>
        </div>
      </div>

      {member.htmStatus === "PENDING_VERIFICATION" ? (
        <p className="mt-3 rounded-xl border border-yellow-200 bg-yellow-50 px-3 py-2 text-xs leading-5 text-yellow-800">
          Menunggu verifikasi bukti:{" "}
          <span className="font-medium">{member.htmReceiptNote ?? "belum ada catatan"}</span>
        </p>
      ) : null}

      {member.role === "panitia" ? (
        <div className="mt-4">
          <p className="text-xs font-medium text-zinc-500">Iuran rapat</p>
          <div className="mt-2 grid grid-cols-3 gap-2">
            {IURAN_ITEMS.map((item) => {
              const paid = member[item.key];
              const busy = busyKey === `iuran:${member.id}:${item.type}`;
              return (
                <button
                  key={item.type}
                  type="button"
                  aria-pressed={paid}
                  disabled={busyKey !== null}
                  onClick={() => onToggleIuran(member, item.type, !paid)}
                  className={`rounded-xl border px-2 py-2 text-center transition disabled:cursor-not-allowed disabled:opacity-50 ${
                    paid
                      ? "border-emerald-700 bg-emerald-700 text-white"
                      : "border-zinc-300 bg-white text-zinc-700 hover:border-zinc-400"
                  }`}
                >
                  <span className="block text-xs font-semibold">{item.label}</span>
                  <span
                    className={`mt-0.5 block text-[10px] ${
                      paid ? "text-emerald-100" : "text-zinc-500"
                    }`}
                  >
                    {busy ? "Menyimpan…" : paid ? "Lunas" : "Belum"}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        {member.htmStatus === "PENDING_VERIFICATION" ? (
          <>
            <button
              type="button"
              onClick={() => onConfirm(member)}
              className="rounded-xl bg-emerald-700 px-3 py-2 text-xs font-semibold text-white transition hover:bg-emerald-800"
            >
              Konfirmasi Lunas
            </button>
            <button
              type="button"
              onClick={() => onReset(member)}
              className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 transition hover:bg-red-100"
            >
              Reset ke Belum Bayar
            </button>
          </>
        ) : member.htmStatus !== "PAID" ? (
          <button
            type="button"
            onClick={() => onPay(member)}
            className="rounded-xl bg-zinc-950 px-3 py-2 text-xs font-semibold text-white transition hover:bg-zinc-800"
          >
            Catat Pembayaran HTM
          </button>
        ) : (
          <span className="text-xs font-medium text-emerald-700">HTM sudah lunas</span>
        )}

        {member.htmPaidAt ? (
          <span className="text-xs text-zinc-400 tabular-nums">
            Bayar terakhir {member.htmPaidAt}
            {member.htmPaymentMethod ? ` · ${member.htmPaymentMethod}` : ""}
          </span>
        ) : null}
      </div>
    </li>
  );
}

function HtmPaymentModal({
  member,
  action,
  htmAmount,
  wallets,
  onClose,
  onSuccess,
  onUnauthorized,
}: {
  member: MemberView;
  action: "PAY" | "CONFIRM";
  htmAmount: number;
  wallets: WalletView[];
  onClose: () => void;
  onSuccess: (member: MemberView, warning?: string) => void;
  onUnauthorized: () => void;
}) {
  const remaining = Math.max(0, htmAmount - member.htmPaidAmount);
  const [paymentMode, setPaymentMode] = useState<"PARTIAL" | "PAID">("PAID");
  const [amount, setAmount] = useState(String(remaining));
  const [walletId, setWalletId] = useState(wallets[0]?.id ?? "");
  const [paymentMethod, setPaymentMethod] = useState<"Cash" | "Transfer">("Cash");
  const [transactionDate, setTransactionDate] = useState(todayInJakarta());
  const [file, setFile] = useState<File | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function changePaymentMode(next: "PARTIAL" | "PAID") {
    setPaymentMode(next);
    if (next === "PAID") setAmount(String(remaining));
  }

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    setFile(event.target.files?.[0] ?? null);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError(null);

    try {
      if (!walletId) throw new Error("Pilih dompet Muni atau Riri.");
      if (action === "PAY") {
        const parsedAmount = Number(amount);
        if (!Number.isInteger(parsedAmount) || parsedAmount <= 0) {
          throw new Error("Nominal pembayaran harus bilangan bulat > 0.");
        }
        if (parsedAmount > remaining) {
          throw new Error(`Nominal melebihi sisa HTM ${formatRupiah(remaining)}.`);
        }
        if (paymentMode === "PAID" && parsedAmount !== remaining) {
          throw new Error(`Pelunasan sisa harus tepat ${formatRupiah(remaining)}.`);
        }
        if (paymentMode === "PARTIAL" && parsedAmount >= remaining) {
          throw new Error("Pembayaran parsial harus kurang dari sisa HTM.");
        }
      }

      const compressedFile = file ? await compressReceiptImage(file) : null;
      const form = new FormData();
      form.set("action", action === "CONFIRM" ? "CONFIRM" : "PAY");
      form.set("walletId", walletId);
      form.set("paymentMethod", paymentMethod);
      form.set("transactionDate", transactionDate);
      if (action === "PAY") {
        form.set("mode", paymentMode);
        form.set("amount", amount);
      }
      if (compressedFile) form.set("receipt", compressedFile);

      const body = await postMemberAction(`/api/members/${member.id}/htm`, form, onUnauthorized);
      onSuccess(body.member, body.uploadWarning);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Pembayaran HTM gagal diproses.");
    } finally {
      setPending(false);
    }
  }

  return (
    <ModalShell
      title={action === "CONFIRM" ? "Konfirmasi Lunas" : "Catat Pembayaran HTM"}
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 text-sm">
          <p className="font-medium text-zinc-900">{member.name}</p>
          <p className="mt-0.5 text-xs text-zinc-500 tabular-nums">
            {action === "CONFIRM"
              ? `Membuat transaksi DEBET sebesar ${formatRupiah(htmAmount)}.`
              : `Sisa HTM saat ini ${formatRupiah(remaining)}.`}
          </p>
        </div>

        {action === "PAY" ? (
          <>
            <div className="grid grid-cols-2 gap-2 rounded-xl bg-zinc-100 p-1">
              <button
                type="button"
                onClick={() => changePaymentMode("PARTIAL")}
                className={`rounded-lg px-3 py-2 text-sm font-semibold transition ${
                  paymentMode === "PARTIAL" ? "bg-white text-zinc-950 shadow-sm" : "text-zinc-500"
                }`}
              >
                Parsial
              </button>
              <button
                type="button"
                onClick={() => changePaymentMode("PAID")}
                className={`rounded-lg px-3 py-2 text-sm font-semibold transition ${
                  paymentMode === "PAID" ? "bg-white text-zinc-950 shadow-sm" : "text-zinc-500"
                }`}
              >
                Lunasi Sisa
              </button>
            </div>

            <label className="block">
              <span className="text-sm font-medium text-zinc-700">Nominal bayar</span>
              <div className="mt-1 flex items-center rounded-xl border border-zinc-300 bg-white focus-within:border-zinc-900 focus-within:ring-2 focus-within:ring-zinc-900/10">
                <span className="pl-3 text-sm text-zinc-400">Rp</span>
                <input
                  inputMode="numeric"
                  value={amount}
                  readOnly={paymentMode === "PAID"}
                  onChange={(event) => setAmount(event.target.value.replace(/\D/g, ""))}
                  className="w-full bg-transparent px-2 py-2.5 text-right font-mono text-base tabular-nums text-zinc-950 outline-none read-only:text-zinc-500"
                />
              </div>
            </label>
          </>
        ) : null}

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="text-sm font-medium text-zinc-700">Dompet</span>
            <select
              value={walletId}
              onChange={(event) => setWalletId(event.target.value)}
              className="mt-1 w-full rounded-xl border border-zinc-300 bg-white px-3 py-2.5 text-sm text-zinc-900"
            >
              {wallets.map((wallet) => (
                <option key={wallet.id} value={wallet.id}>
                  {wallet.holderName} · {wallet.channel}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="text-sm font-medium text-zinc-700">Metode</span>
            <select
              value={paymentMethod}
              onChange={(event) => setPaymentMethod(event.target.value as "Cash" | "Transfer")}
              className="mt-1 w-full rounded-xl border border-zinc-300 bg-white px-3 py-2.5 text-sm text-zinc-900"
            >
              <option value="Cash">Cash</option>
              <option value="Transfer">Transfer</option>
            </select>
          </label>
        </div>

        <label className="block">
          <span className="text-sm font-medium text-zinc-700">Tanggal transaksi</span>
          <input
            type="date"
            value={transactionDate}
            onChange={(event) => setTransactionDate(event.target.value)}
            className="mt-1 w-full rounded-xl border border-zinc-300 bg-white px-3 py-2.5 text-sm text-zinc-900"
          />
        </label>

        <label className="block">
          <span className="text-sm font-medium text-zinc-700">Bukti transfer (opsional)</span>
          <input
            type="file"
            accept="image/*"
            onChange={handleFileChange}
            className="mt-1 block w-full text-xs text-zinc-500 file:mr-3 file:rounded-lg file:border-0 file:bg-zinc-100 file:px-3 file:py-2 file:text-xs file:font-semibold file:text-zinc-700"
          />
          <span className="mt-1 block text-[11px] leading-4 text-zinc-500">
            Dikompres otomatis menjadi JPEG maksimal 300 KB dan 1280px.
          </span>
        </label>

        {error ? (
          <p
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 tabular-nums"
          >
            {error}
          </p>
        ) : null}

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onClose}
            disabled={pending}
            className="rounded-xl border border-zinc-300 bg-white px-4 py-2.5 text-sm font-semibold text-zinc-700 transition hover:bg-zinc-50 disabled:opacity-50"
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={pending}
            className="rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {pending
              ? "Menyimpan…"
              : action === "CONFIRM"
                ? "Konfirmasi Lunas"
                : "Simpan Pembayaran"}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

function ResetPendingModal({
  member,
  onClose,
  onSuccess,
  onUnauthorized,
}: {
  member: MemberView;
  onClose: () => void;
  onSuccess: (member: MemberView) => void;
  onUnauthorized: () => void;
}) {
  const [reason, setReason] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    if (!reason.trim()) {
      setError("Alasan reset wajib diisi.");
      return;
    }

    setPending(true);
    setError(null);
    try {
      const form = new FormData();
      form.set("action", "RESET");
      form.set("reason", reason.trim());
      const body = await postMemberAction(`/api/members/${member.id}/htm`, form, onUnauthorized);
      onSuccess(body.member);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Reset status gagal diproses.");
    } finally {
      setPending(false);
    }
  }

  return (
    <ModalShell title="Reset ke Belum Bayar" onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <p className="text-sm leading-6 text-zinc-600">
          Status <span className="font-medium text-zinc-900">{member.name}</span> akan diubah dari
          PENDING_VERIFICATION menjadi UNPAID. Alasan wajib dicatat ke audit log.
        </p>
        <label className="block">
          <span className="text-sm font-medium text-zinc-700">Alasan reset</span>
          <textarea
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            rows={3}
            className="mt-1 w-full rounded-xl border border-zinc-300 bg-white px-3 py-2.5 text-sm text-zinc-900 outline-none focus:border-zinc-900 focus:ring-2 focus:ring-zinc-900/10"
            placeholder="Contoh: Bukti transfer tidak valid atau bukan milik anggota."
          />
        </label>

        {error ? (
          <p
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 tabular-nums"
          >
            {error}
          </p>
        ) : null}

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onClose}
            disabled={pending}
            className="rounded-xl border border-zinc-300 bg-white px-4 py-2.5 text-sm font-semibold text-zinc-700 transition hover:bg-zinc-50 disabled:opacity-50"
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={pending}
            className="rounded-xl bg-red-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-red-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {pending ? "Menyimpan…" : "Reset Status"}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

function ModalShell({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4">
      <div className="max-h-[92vh] w-full overflow-y-auto rounded-t-2xl bg-white p-5 shadow-xl sm:max-w-md sm:rounded-2xl sm:p-6">
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="text-base font-semibold tracking-tight text-zinc-950">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="rounded-lg px-2 py-1 text-lg leading-none text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-700"
          >
            ×
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function MessagePanel({ message, onDismiss }: { message: Message; onDismiss: () => void }) {
  const styles: Record<Message["type"], string> = {
    success: "border-emerald-200 bg-emerald-50 text-emerald-800",
    warning: "border-amber-200 bg-amber-50 text-amber-800",
    error: "border-red-200 bg-red-50 text-red-800",
  };

  return (
    <section
      role={message.type === "error" ? "alert" : "status"}
      className={`flex items-start justify-between gap-3 rounded-2xl border px-4 py-3 text-sm ${styles[message.type]}`}
    >
      <p className="leading-6">{message.text}</p>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Tutup pesan"
        className="rounded-lg px-1.5 py-0.5 text-base leading-none opacity-60 transition hover:opacity-100"
      >
        ×
      </button>
    </section>
  );
}
