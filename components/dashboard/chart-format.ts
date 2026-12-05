const dayShort = new Intl.DateTimeFormat("id-ID", {
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});

const dayLong = new Intl.DateTimeFormat("id-ID", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

function toDate(isoDate: string): Date {
  return new Date(`${isoDate}T00:00:00Z`);
}

export function formatDayLabel(isoDate: string): string {
  const parsed = toDate(isoDate);
  return Number.isNaN(parsed.getTime()) ? isoDate : dayShort.format(parsed);
}

export function formatDayLong(isoDate: string): string {
  const parsed = toDate(isoDate);
  return Number.isNaN(parsed.getTime()) ? isoDate : dayLong.format(parsed);
}

function trimDecimal(value: number): string {
  const rounded = value >= 10 ? Math.round(value) : Math.round(value * 10) / 10;
  return String(rounded).replace(".", ",");
}

/** Format ringkas untuk sumbu Y: 500 rb, 2 jt. Bukan untuk tooltip. */
export function formatCompactRupiah(value: number): string {
  const sign = value < 0 ? "-" : "";
  const abs = Math.abs(value);
  if (abs >= 1_000_000_000) return `${sign}${trimDecimal(abs / 1_000_000_000)} M`;
  if (abs >= 1_000_000) return `${sign}${trimDecimal(abs / 1_000_000)} jt`;
  if (abs >= 1_000) return `${sign}${trimDecimal(abs / 1_000)} rb`;
  return `${sign}${Math.round(abs)}`;
}
