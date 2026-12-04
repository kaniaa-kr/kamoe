import type { DbExecutor } from "./executor";
import { appSettings } from "./schema";

export type AppSettings = {
  htmAmount: number;
  iuranAmount: number;
  activePhaseCode: string;
};

const REQUIRED_KEYS = ["htm_amount", "iuran_amount", "active_phase_code"] as const;

export async function getAppSettings(db: DbExecutor): Promise<AppSettings> {
  const rows = await db.select().from(appSettings);
  const values = new Map(rows.map((row) => [row.key, row.value]));

  const missing = REQUIRED_KEYS.filter((key) => !values.has(key));
  if (missing.length > 0) {
    throw new Error(
      `app_settings belum lengkap. Key yang hilang: ${missing.join(", ")}. Jalankan seed database.`,
    );
  }

  const htmAmount = Number(values.get("htm_amount"));
  const iuranAmount = Number(values.get("iuran_amount"));
  const activePhaseCode = values.get("active_phase_code") ?? "";

  if (!Number.isFinite(htmAmount) || htmAmount <= 0) {
    throw new Error("app_settings.htm_amount tidak valid.");
  }
  if (!Number.isFinite(iuranAmount) || iuranAmount <= 0) {
    throw new Error("app_settings.iuran_amount tidak valid.");
  }
  if (!activePhaseCode) {
    throw new Error("app_settings.active_phase_code tidak valid.");
  }

  return { htmAmount, iuranAmount, activePhaseCode };
}
