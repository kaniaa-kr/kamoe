/**
 * Konstanta global aplikasi.
 *
 * Tanggal kegiatan Outbound + PMKM 2026 adalah 12–14 Desember 2026.
 * Aturan pemetaan `event_day`:
 * - tanggal < 2026-12-12  -> "Pra-Acara"
 * - 2026-12-12           -> "Hari 1"
 * - 2026-12-13           -> "Hari 2"
 * - 2026-12-14           -> "Hari 3"
 * - tanggal > 2026-12-14  -> "Pasca-Acara"
 */
export const APP_NAME = "Kamoe";
export const APP_TAGLINE = "Kamoe — Kas Moeni PARTISI 2026";

export const EVENT_START_DATE = "2026-12-12";
export const EVENT_END_DATE = "2026-12-14";

export const EVENT_DAYS = ["Pra-Acara", "Hari 1", "Hari 2", "Hari 3", "Pasca-Acara"] as const;

export type EventDay = (typeof EVENT_DAYS)[number];

export function mapEventDay(date: string): EventDay {
  if (date < EVENT_START_DATE) return "Pra-Acara";
  if (date === "2026-12-12") return "Hari 1";
  if (date === "2026-12-13") return "Hari 2";
  if (date === "2026-12-14") return "Hari 3";
  return "Pasca-Acara";
}

export const DIVISIONS = [
  "Sekretaris",
  "Acara",
  "HPDD",
  "Perlengkapan",
  "Kesehatan",
  "Konsumsi",
  "Bendahara",
  "KKD",
] as const;

export type Division = (typeof DIVISIONS)[number];

export const WALLET_HOLDERS = ["Muni (Tunai)", "Muni (DANA)", "Riri"] as const;
export type WalletHolder = (typeof WALLET_HOLDERS)[number];
export const DEFAULT_WALLET_CHANNEL = "Cash";
export const MUNI_CASH_WALLET_ID = "1797b7b5-7209-4a59-872e-07e294db915f";

export const WALLET_DEFINITIONS: ReadonlyArray<{
  holderName: WalletHolder;
  channel: string;
  id?: string;
}> = [
  { holderName: "Muni (Tunai)", channel: "Cash", id: MUNI_CASH_WALLET_ID },
  { holderName: "Muni (DANA)", channel: "DANA" },
  { holderName: "Riri", channel: "Cash" },
];

/** Total saldo pembuka file kanonik PARTISI 2026. */
export const INITIAL_BALANCE_TOTAL = 2_051_400;

export const PIN_LENGTH = 6;
export const SESSION_COOKIE_NAME = "kamoe_session";
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;
export const RATE_LIMIT_MAX_FAILURES = 5;
export const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;

export const IMPORT_SOURCE = "IMPORT";
export const MANUAL_SOURCE = "MANUAL";
export const SYSTEM_IMPORTER_ACTOR = "SYSTEM_IMPORTER";
