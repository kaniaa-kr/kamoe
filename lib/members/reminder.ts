import { APP_NAME } from "../constants";
import { formatRupiah } from "../format";

export type ReminderMember = {
  name: string;
  role: string;
  htmStatus: string;
  htmPaidAmount: number;
  excludedFromHtm: boolean;
  rabes1Paid: boolean;
  rabes2Paid: boolean;
  ratekPaid: boolean;
};

const IURAN_LABELS = [
  ["rabes1Paid", "Rabes 1"],
  ["rabes2Paid", "Rabes 2"],
  ["ratekPaid", "Ratek"],
] as const;

function outstandingHtm(members: ReminderMember[], htmAmount: number) {
  return members
    .filter((member) => member.htmStatus !== "PAID" || member.htmPaidAmount < htmAmount)
    .sort((left, right) => left.name.localeCompare(right.name, "id"));
}

function unpaidIuran(member: ReminderMember): string[] {
  return IURAN_LABELS.filter(([key]) => !member[key]).map(([, label]) => label);
}

/**
 * Menyusun teks daftar tunggakan yang siap ditempel ke WhatsApp.
 * Semua nominal memakai format Rupiah dan dikelompokkan per jenis tunggakan.
 */
export function buildArrearsReminder(members: ReminderMember[], htmAmount: number): string {
  const panitia = members.filter((member) => member.role === "panitia");
  const peserta = members.filter((member) => member.role === "peserta");

  const htmPanitia = outstandingHtm(
    panitia.filter((member) => !member.excludedFromHtm),
    htmAmount,
  );
  const htmPeserta = outstandingHtm(
    peserta.filter((member) => !member.excludedFromHtm),
    htmAmount,
  );
  const iuranPanitia = panitia
    .map((member) => ({ member, unpaid: unpaidIuran(member) }))
    .filter((entry) => entry.unpaid.length > 0)
    .sort((left, right) => left.member.name.localeCompare(right.member.name, "id"));

  const blocks: string[] = [`*Daftar Tunggakan ${APP_NAME} — PARTISI 2026*`];

  if (htmPanitia.length > 0) {
    blocks.push(
      [
        `*HTM Panitia (${htmPanitia.length})*`,
        ...htmPanitia.map(
          (member, index) =>
            `${index + 1}. ${member.name} — sisa ${formatRupiah(htmAmount - member.htmPaidAmount)}`,
        ),
      ].join("\n"),
    );
  }

  if (iuranPanitia.length > 0) {
    blocks.push(
      [
        `*Iuran Rapat Panitia (${iuranPanitia.length})*`,
        ...iuranPanitia.map(
          (entry, index) => `${index + 1}. ${entry.member.name} — ${entry.unpaid.join(", ")}`,
        ),
      ].join("\n"),
    );
  }

  if (htmPeserta.length > 0) {
    blocks.push(
      [
        `*HTM Peserta (${htmPeserta.length})*`,
        ...htmPeserta.map(
          (member, index) =>
            `${index + 1}. ${member.name} — sisa ${formatRupiah(htmAmount - member.htmPaidAmount)}`,
        ),
      ].join("\n"),
    );
  }

  if (blocks.length === 1) {
    blocks.push("Tidak ada tunggakan. Seluruh anggota sudah lunas.");
  }

  return blocks.join("\n\n");
}
