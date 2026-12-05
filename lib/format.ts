const rupiahFormatter = new Intl.NumberFormat("id-ID", {
  style: "currency",
  currency: "IDR",
  maximumFractionDigits: 0,
});

const digitsFormatter = new Intl.NumberFormat("id-ID");

const dateFormatter = new Intl.DateTimeFormat("id-ID", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

export function formatRupiah(value: number): string {
  return rupiahFormatter.format(value).replace(/\u00a0/g, " ");
}

/** Memformat angka mentah menjadi ribuan bertitik, mis. "85000" -> "85.000". */
export function formatDigits(value: string | number): string {
  const digits = String(value).replace(/\D/g, "");
  if (!digits) return "";
  return digitsFormatter.format(Number(digits));
}

/** Memformat tanggal ISO (YYYY-MM-DD) menjadi "4 Des 2026". */
export function formatDate(isoDate: string): string {
  const parsed = new Date(`${isoDate}T00:00:00Z`);
  return Number.isNaN(parsed.getTime()) ? isoDate : dateFormatter.format(parsed);
}

/** Menerjemahkan nilai metode bayar dari basis data ke bahasa layar. */
export function formatPaymentMethod(value: string): string {
  return value.toLowerCase() === "cash" ? "Tunai" : value;
}
