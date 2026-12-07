"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, type ChangeEvent, type FormEvent } from "react";
import { Check, ChevronDown, Copy, Search, Settings2, UserRound } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Chip, Segmented } from "@/components/ui/chip";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { Progress } from "@/components/ui/progress";
import { useToast } from "@/components/ui/toast";
import { todayInJakarta } from "@/lib/dates";
import { formatDate, formatDigits, formatPaymentMethod, formatRupiah } from "@/lib/format";
import { compressReceiptImage } from "@/lib/images/compress-image";
import { canToggleHtmExclusion, isHtmUnpaid } from "@/lib/members/excluded";
import { buildArrearsReminder } from "@/lib/members/reminder";
import { cn } from "@/lib/utils";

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
  excludedFromHtm: boolean;
  hasActiveHtmDebet: boolean;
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

type StatusFilter = "ALL" | "EXCLUDED" | HtmStatus;

export function filterMembersByStatus<T extends { htmStatus: string; excludedFromHtm: boolean }>(
  members: readonly T[],
  statusFilter: StatusFilter,
): T[] {
  return members.filter((member) => {
    if (statusFilter === "EXCLUDED") return member.excludedFromHtm;
    if (statusFilter === "UNPAID") return isHtmUnpaid(member);
    if (statusFilter === "ALL") return true;
    return member.htmStatus === statusFilter;
  });
}

const STATUS_META: Record<
  HtmStatus,
  { label: string; tone: "success" | "warning" | "danger" | "primary" }
> = {
  UNPAID: { label: "Belum bayar", tone: "danger" },
  PARTIAL: { label: "Kurang bayar", tone: "warning" },
  PENDING_VERIFICATION: { label: "Menunggu dicek", tone: "primary" },
  PAID: { label: "Lunas", tone: "success" },
};

const IURAN_ITEMS = [
  { key: "rabes1Paid", type: "RABES_1", label: "Rabes 1" },
  { key: "rabes2Paid", type: "RABES_2", label: "Rabes 2" },
  { key: "ratekPaid", type: "RATEK", label: "Ratek" },
] as const;

const STATUS_FILTERS: ReadonlyArray<{ value: StatusFilter; label: string }> = [
  { value: "ALL", label: "Semua" },
  { value: "UNPAID", label: "Belum bayar" },
  { value: "PARTIAL", label: "Kurang bayar" },
  { value: "PAID", label: "Lunas" },
  { value: "PENDING_VERIFICATION", label: "Menunggu dicek" },
  { value: "EXCLUDED", label: "Tidak wajib HTM" },
];

async function postMemberAction(
  path: string,
  form: FormData,
  onUnauthorized: () => void,
): Promise<ApiResponse & { member: MemberView }> {
  const response = await fetch(path, { method: "POST", body: form });
  const body = (await response.json().catch(() => ({}))) as ApiResponse;

  if (response.status === 401) {
    onUnauthorized();
    throw new Error("Sesi berakhir. Silakan masuk kembali.");
  }
  if (!response.ok) {
    const issue = body.issues?.[0];
    throw new Error(
      issue
        ? `${body.message ?? "Data belum lengkap"} (${issue.message})`
        : (body.message ?? "Permintaan gagal diproses. Coba lagi."),
    );
  }
  if (!body.member) {
    throw new Error("Data anggota terbaru tidak diterima. Muat ulang halaman.");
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

function memberPatch(member: MemberView): Omit<MemberView, "hasActiveHtmDebet"> {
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
    excludedFromHtm: member.excludedFromHtm,
    rabes1Paid: member.rabes1Paid,
    rabes2Paid: member.rabes2Paid,
    ratekPaid: member.ratekPaid,
  };
}

function initialsOf(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

function walletLabel(wallet: WalletView): string {
  return `Kas ${wallet.holderName} (${wallet.channel.toLowerCase() === "cash" ? "tunai" : wallet.channel.toLowerCase()})`;
}

export function MembersClient({
  initialMembers,
  wallets,
  htmAmount,
  iuranAmount,
}: MembersClientProps) {
  const router = useRouter();
  const { toast } = useToast();
  const [members, setMembers] = useState(initialMembers);
  const [tab, setTab] = useState<"panitia" | "peserta">("panitia");
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [paymentTarget, setPaymentTarget] = useState<PaymentTarget | null>(null);
  const [resetTarget, setResetTarget] = useState<MemberView | null>(null);
  const [iuranWalletId, setIuranWalletId] = useState(wallets[0]?.id ?? "");
  const [iuranDate, setIuranDate] = useState(todayInJakarta());

  const panitiaCount = members.filter((member) => member.role === "panitia").length;
  const pesertaCount = members.filter((member) => member.role === "peserta").length;

  const tabMembers = useMemo(() => members.filter((member) => member.role === tab), [members, tab]);

  const summary = useMemo(
    () => ({
      paid: tabMembers.filter((member) => member.htmStatus === "PAID").length,
      partial: tabMembers.filter((member) => member.htmStatus === "PARTIAL").length,
      unpaid: tabMembers.filter(isHtmUnpaid).length,
      pending: tabMembers.filter((member) => member.htmStatus === "PENDING_VERIFICATION").length,
      excluded: tabMembers.filter((member) => member.excludedFromHtm).length,
    }),
    [tabMembers],
  );

  function goToLogin() {
    router.replace("/login?next=/members");
  }

  const visibleMembers = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    return filterMembersByStatus(tabMembers, statusFilter).filter((member) => {
      if (!normalizedQuery) return true;
      return (
        member.name.toLowerCase().includes(normalizedQuery) ||
        (member.division ?? "").toLowerCase().includes(normalizedQuery)
      );
    });
  }, [tabMembers, query, statusFilter]);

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
      toast(
        enabled
          ? `Iuran ${label} ${member.name} tercatat.`
          : `Iuran ${label} ${member.name} dibatalkan.`,
      );
    } catch (error) {
      toast(error instanceof Error ? error.message : "Iuran gagal disimpan.", "error");
    } finally {
      setBusyKey(null);
    }
  }

  async function handleToggleExcluded(member: MemberView, excluded: boolean) {
    if (busyKey) return;
    setBusyKey(`excluded:${member.id}`);

    try {
      const form = new FormData();
      form.set("excluded", String(excluded));

      const body = await postMemberAction(
        `/api/members/${member.id}/excluded-htm`,
        form,
        goToLogin,
      );
      updateMember(body.member);
      toast(
        excluded
          ? `${member.name} ditandai tidak wajib HTM.`
          : `Tanda tidak wajib HTM ${member.name} dibatalkan.`,
      );
    } catch (error) {
      toast(
        error instanceof Error ? error.message : "Tanda tidak wajib HTM gagal disimpan.",
        "error",
      );
    } finally {
      setBusyKey(null);
    }
  }

  async function handleCopyReminder() {
    try {
      const text = buildArrearsReminder(members, htmAmount);
      await copyToClipboard(text);
      toast("Daftar tagihan disalin. Tempel langsung di WhatsApp.");
    } catch (error) {
      toast(error instanceof Error ? error.message : "Gagal menyalin daftar tagihan.", "error");
    }
  }

  function handlePaymentSuccess(member: MemberView, warning?: string) {
    updateMember(member);
    setPaymentTarget(null);
    toast(warning ?? "Pembayaran tersimpan.", warning ? "info" : "success");
  }

  function handleResetSuccess(member: MemberView) {
    updateMember(member);
    setResetTarget(null);
    toast("Status anggota kembali menjadi belum bayar.");
  }

  return (
    <div className="space-y-4">
      <section className="rounded-card border border-line bg-surface p-4 sm:p-5">
        <Segmented
          value={tab}
          onChange={setTab}
          label="Kelompok anggota"
          items={[
            { value: "panitia", label: "Panitia", count: panitiaCount },
            { value: "peserta", label: "Peserta", count: pesertaCount },
          ]}
        />

        <div className="mt-4 grid grid-cols-3 gap-2">
          <SummaryStat label="Lunas" value={summary.paid} tone="success" />
          <SummaryStat label="Kurang bayar" value={summary.partial} tone="warning" />
          <SummaryStat label="Belum bayar" value={summary.unpaid} tone="danger" />
        </div>
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
          {summary.pending > 0 ? <span>{summary.pending} anggota menunggu dicek.</span> : null}
          <span>Tidak wajib HTM: {summary.excluded}</span>
        </div>

        <div className="mt-4 flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted"
              aria-hidden
            />
            <Input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Cari nama atau bidang"
              aria-label="Cari anggota"
              className="pl-9"
            />
          </div>
          <Button variant="secondary" onClick={handleCopyReminder}>
            <Copy className="size-4" aria-hidden />
            Salin tagihan WhatsApp
          </Button>
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          {STATUS_FILTERS.map((filter) => (
            <Chip
              key={filter.value}
              active={statusFilter === filter.value}
              onClick={() => setStatusFilter(filter.value)}
            >
              {filter.label}
            </Chip>
          ))}
        </div>

        <details className="group mt-3 rounded-control border border-line bg-canvas">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-2.5 text-sm font-medium text-muted">
            <span className="flex items-center gap-2">
              <Settings2 className="size-4" aria-hidden />
              Pengaturan iuran
            </span>
            <ChevronDown
              className="size-4 transition-transform group-open:rotate-180"
              aria-hidden
            />
          </summary>
          <div className="grid gap-3 border-t border-line px-3 py-3 sm:grid-cols-2">
            <Field label="Pemegang kas" htmlFor="iuran-wallet">
              <Select
                id="iuran-wallet"
                value={iuranWalletId}
                onChange={(event) => setIuranWalletId(event.target.value)}
              >
                {wallets.map((wallet) => (
                  <option key={wallet.id} value={wallet.id}>
                    {walletLabel(wallet)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Tanggal iuran" htmlFor="iuran-date">
              <Input
                id="iuran-date"
                type="date"
                value={iuranDate}
                onChange={(event) => setIuranDate(event.target.value)}
              />
            </Field>
          </div>
        </details>
      </section>

      <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-sm text-muted">
        <span>{visibleMembers.length} anggota ditampilkan</span>
        <span className="font-mono tabular-nums">
          Iuran per rapat {formatRupiah(iuranAmount)} · HTM {formatRupiah(htmAmount)}
        </span>
      </div>

      {visibleMembers.length === 0 ? (
        <EmptyState
          icon={<UserRound className="size-5" aria-hidden />}
          title="Tidak ada anggota yang cocok"
          description="Ubah kata pencarian atau pilih filter lain."
          action={
            <Button
              variant="secondary"
              onClick={() => {
                setQuery("");
                setStatusFilter("ALL");
              }}
            >
              Tampilkan semua anggota
            </Button>
          }
        />
      ) : (
        <ul className="space-y-2">
          {visibleMembers.map((member) => (
            <MemberRow
              key={member.id}
              member={member}
              htmAmount={htmAmount}
              busyKey={busyKey}
              onPay={(target) => setPaymentTarget({ member: target, action: "PAY" })}
              onConfirm={(target) => setPaymentTarget({ member: target, action: "CONFIRM" })}
              onReset={(target) => setResetTarget(target)}
              onToggleIuran={handleToggleIuran}
              onToggleExcluded={handleToggleExcluded}
            />
          ))}
        </ul>
      )}

      {paymentTarget ? (
        <HtmPaymentDialog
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
        <ResetPendingDialog
          member={resetTarget}
          onClose={() => setResetTarget(null)}
          onSuccess={handleResetSuccess}
          onUnauthorized={goToLogin}
        />
      ) : null}
    </div>
  );
}

function SummaryStat({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone: "success" | "warning" | "danger";
}) {
  const toneClass =
    tone === "success" ? "text-success" : tone === "warning" ? "text-warning" : "text-danger";
  return (
    <div className="rounded-control border border-line bg-canvas px-3 py-2.5">
      <p className="text-sm text-muted">{label}</p>
      <p className={cn("mt-0.5 text-xl font-semibold tabular-nums", toneClass)}>{value}</p>
    </div>
  );
}

function MemberRow({
  member,
  htmAmount,
  busyKey,
  onPay,
  onConfirm,
  onReset,
  onToggleIuran,
  onToggleExcluded,
}: {
  member: MemberView;
  htmAmount: number;
  busyKey: string | null;
  onPay: (member: MemberView) => void;
  onConfirm: (member: MemberView) => void;
  onReset: (member: MemberView) => void;
  onToggleIuran: (member: MemberView, paymentType: IuranType, enabled: boolean) => void;
  onToggleExcluded: (member: MemberView, excluded: boolean) => void;
}) {
  const status = STATUS_META[member.htmStatus];
  const remaining = Math.max(0, htmAmount - member.htmPaidAmount);
  const percentage = htmAmount > 0 ? (member.htmPaidAmount / htmAmount) * 100 : 0;
  const canToggleExcluded = canToggleHtmExclusion(member);
  const statusBadge = member.excludedFromHtm ? (
    <StatusBadge tone="neutral" className="whitespace-nowrap">
      Tidak wajib HTM
    </StatusBadge>
  ) : (
    <StatusBadge tone={status.tone} className="whitespace-nowrap">
      {status.label}
    </StatusBadge>
  );

  return (
    <li className="rounded-card border border-line bg-surface px-3 py-3 sm:px-4">
      <div className="flex flex-col gap-2.5 lg:grid lg:grid-cols-[minmax(0,1.4fr)_7rem_minmax(12rem,1fr)_10rem] lg:items-center lg:gap-x-4 lg:gap-y-2.5">
        <div className="flex min-w-0 items-center gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary-soft text-sm font-semibold text-primary">
            {initialsOf(member.name)}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold text-ink">{member.name}</p>
            <p className="truncate text-sm text-muted">{member.division ?? "Tanpa bidang"}</p>
          </div>
          <span className="lg:hidden">{statusBadge}</span>
        </div>

        <div className="hidden lg:block">{statusBadge}</div>

        <div className="min-w-0">
          <div className="flex items-center justify-between gap-2 text-sm lg:flex-col lg:items-start lg:gap-0">
            <span className="text-muted">HTM</span>
            <span className="whitespace-nowrap font-mono font-medium tabular-nums text-ink">
              {formatRupiah(member.htmPaidAmount)} / {formatRupiah(htmAmount)}
            </span>
          </div>
          <div className="mt-1.5">
            <Progress value={percentage} label={`Pembayaran HTM ${member.name}`} />
          </div>
          {member.excludedFromHtm ? (
            <p className="mt-1 text-sm text-muted">Tidak ditagihkan HTM</p>
          ) : remaining > 0 ? (
            <p className="mt-1 font-mono text-sm tabular-nums text-muted">
              Kurang {formatRupiah(remaining)}
            </p>
          ) : null}
        </div>

        {member.role === "panitia" ? (
          <div className="flex flex-wrap items-center gap-2 lg:col-span-4 lg:row-start-2 lg:pl-13">
            <span className="text-sm text-muted">Iuran rapat</span>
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
                  className={cn(
                    "inline-flex h-11 items-center gap-1 whitespace-nowrap rounded-full border px-3 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60 lg:h-9 lg:px-2.5",
                    paid
                      ? "border-success/30 bg-success-soft text-success"
                      : "border-line bg-surface text-muted hover:text-ink",
                  )}
                >
                  {paid ? <Check className="size-3.5" aria-hidden /> : null}
                  {busy ? "Menyimpan…" : item.label}
                </button>
              );
            })}
          </div>
        ) : null}

        <div className="flex flex-wrap items-center justify-end gap-2 lg:col-start-4 lg:row-start-1 lg:min-w-0 lg:flex-col lg:items-end lg:gap-1.5">
          {canToggleExcluded ? (
            <Button
              size="sm"
              variant="secondary"
              disabled={busyKey !== null}
              className="whitespace-nowrap lg:w-full"
              onClick={() => onToggleExcluded(member, !member.excludedFromHtm)}
            >
              {busyKey === `excluded:${member.id}`
                ? "Menyimpan…"
                : member.excludedFromHtm
                  ? "Batalkan tanda"
                  : "Tandai tidak wajib HTM"}
            </Button>
          ) : null}
          {member.excludedFromHtm ? null : member.htmStatus === "PENDING_VERIFICATION" ? (
            <>
              <Button
                size="sm"
                className="whitespace-nowrap lg:w-full"
                onClick={() => onConfirm(member)}
              >
                Konfirmasi
              </Button>
              <Button
                size="sm"
                variant="dangerGhost"
                className="whitespace-nowrap lg:w-full"
                onClick={() => onReset(member)}
              >
                Reset
              </Button>
            </>
          ) : member.htmStatus !== "PAID" ? (
            <Button
              size="sm"
              variant="soft"
              className="whitespace-nowrap lg:w-full"
              onClick={() => onPay(member)}
            >
              Catat bayar
            </Button>
          ) : (
            <span className="text-sm font-medium text-success">Sudah lunas</span>
          )}
        </div>
      </div>

      {member.htmStatus === "PENDING_VERIFICATION" && member.htmReceiptNote ? (
        <p className="mt-2 text-sm text-warning">Bukti: {member.htmReceiptNote}</p>
      ) : null}

      {member.htmPaidAt ? (
        <p className="mt-1.5 text-sm text-muted tabular-nums">
          Bayar terakhir {formatDate(member.htmPaidAt)}
          {member.htmPaymentMethod ? ` · ${formatPaymentMethod(member.htmPaymentMethod)}` : ""}
        </p>
      ) : null}
    </li>
  );
}

function HtmPaymentDialog({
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
      if (!walletId) throw new Error("Pilih kantong kas.");
      if (action === "PAY") {
        const parsedAmount = Number(amount);
        if (!Number.isInteger(parsedAmount) || parsedAmount <= 0) {
          throw new Error("Nominal pembayaran harus bilangan bulat lebih dari 0.");
        }
        if (parsedAmount > remaining) {
          throw new Error(`Nominal melebihi sisa HTM ${formatRupiah(remaining)}.`);
        }
        if (paymentMode === "PAID" && parsedAmount !== remaining) {
          throw new Error(`Pelunasan sisa harus tepat ${formatRupiah(remaining)}.`);
        }
        if (paymentMode === "PARTIAL" && parsedAmount >= remaining) {
          throw new Error("Pembayaran sebagian harus kurang dari sisa HTM.");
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
      setError(caught instanceof Error ? caught.message : "Pembayaran gagal disimpan. Coba lagi.");
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={action === "CONFIRM" ? "Konfirmasi pembayaran" : "Catat pembayaran"}
      description={member.name}
      variant="sheet"
      dismissible={!pending}
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose} disabled={pending}>
            Batal
          </Button>
          <Button type="submit" form="htm-payment-form" disabled={pending}>
            {pending
              ? "Menyimpan…"
              : action === "CONFIRM"
                ? "Konfirmasi pembayaran"
                : "Simpan pembayaran"}
          </Button>
        </div>
      }
    >
      <form id="htm-payment-form" onSubmit={handleSubmit} className="space-y-4">
        <div className="rounded-control bg-canvas px-3 py-2.5">
          <p className="font-medium text-ink">{member.name}</p>
          <p className="font-mono text-sm text-muted tabular-nums">
            {action === "CONFIRM"
              ? `Pemasukan HTM ${formatRupiah(htmAmount)} akan dicatat.`
              : `Sisa HTM ${formatRupiah(remaining)}.`}
          </p>
        </div>

        {action === "PAY" ? (
          <>
            <Segmented
              value={paymentMode}
              onChange={changePaymentMode}
              label="Cara bayar"
              items={[
                { value: "PAID", label: "Lunasi sisa" },
                { value: "PARTIAL", label: "Bayar sebagian" },
              ]}
            />

            <Field
              label="Nominal bayar"
              htmlFor="htm-amount"
              hint={paymentMode === "PAID" ? "Otomatis sesuai sisa HTM." : undefined}
            >
              <div className="relative">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted">
                  Rp
                </span>
                <Input
                  id="htm-amount"
                  inputMode="numeric"
                  value={formatDigits(amount)}
                  readOnly={paymentMode === "PAID"}
                  onChange={(event) => setAmount(event.target.value.replace(/\D/g, ""))}
                  className="pl-9 text-right font-mono font-semibold tabular-nums read-only:text-muted"
                />
              </div>
            </Field>
          </>
        ) : null}

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Pemegang kas" htmlFor="htm-wallet">
            <Select
              id="htm-wallet"
              value={walletId}
              onChange={(event) => setWalletId(event.target.value)}
            >
              {wallets.map((wallet) => (
                <option key={wallet.id} value={wallet.id}>
                  {walletLabel(wallet)}
                </option>
              ))}
            </Select>
          </Field>

          <Field label="Metode" htmlFor="htm-method">
            <Select
              id="htm-method"
              value={paymentMethod}
              onChange={(event) => setPaymentMethod(event.target.value as "Cash" | "Transfer")}
            >
              <option value="Cash">Tunai</option>
              <option value="Transfer">Transfer</option>
            </Select>
          </Field>
        </div>

        <Field label="Tanggal pembayaran" htmlFor="htm-date">
          <Input
            id="htm-date"
            type="date"
            value={transactionDate}
            onChange={(event) => setTransactionDate(event.target.value)}
          />
        </Field>

        <Field
          label="Bukti pembayaran (opsional)"
          htmlFor="htm-receipt"
          hint="Foto dikompres otomatis agar ringan."
        >
          <input
            id="htm-receipt"
            type="file"
            accept="image/*"
            onChange={handleFileChange}
            className="block w-full text-sm text-muted file:mr-3 file:rounded-control file:border-0 file:bg-canvas file:px-3 file:py-2 file:text-sm file:font-semibold file:text-ink"
          />
        </Field>

        {error ? (
          <p role="alert" className="rounded-control bg-danger-soft px-3 py-2 text-sm text-danger">
            {error}
          </p>
        ) : null}
      </form>
    </Dialog>
  );
}

function ResetPendingDialog({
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
      setError("Alasan wajib diisi.");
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
      setError(caught instanceof Error ? caught.message : "Status gagal diubah. Coba lagi.");
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title="Kembalikan ke belum bayar"
      description={member.name}
      variant="sheet"
      dismissible={!pending}
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose} disabled={pending}>
            Batal
          </Button>
          <Button type="submit" form="reset-member-form" variant="danger" disabled={pending}>
            {pending ? "Menyimpan…" : "Kembalikan status"}
          </Button>
        </div>
      }
    >
      <form id="reset-member-form" onSubmit={handleSubmit} className="space-y-4">
        <p className="text-sm leading-6 text-muted">
          Status <span className="font-medium text-ink">{member.name}</span> akan kembali menjadi
          belum bayar. Alasan dicatat untuk riwayat.
        </p>

        <Field label="Alasan" htmlFor="reset-reason">
          <Textarea
            id="reset-reason"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            rows={3}
            placeholder="Contoh: Bukti transfer tidak valid atau bukan milik anggota."
          />
        </Field>

        {error ? (
          <p role="alert" className="rounded-control bg-danger-soft px-3 py-2 text-sm text-danger">
            {error}
          </p>
        ) : null}
      </form>
    </Dialog>
  );
}
