import { eq } from "drizzle-orm";
import { DEFAULT_WALLET_CHANNEL, WALLET_HOLDERS } from "../constants";
import { closeDb, getDb, type Db } from "./index";
import { appSettings, wallets } from "./schema";

export const DEFAULT_APP_SETTINGS = {
  htm_amount: "85000",
  iuran_amount: "3000",
  active_phase_code: "3",
} as const;

export async function seedAppSettings(db: Db): Promise<void> {
  for (const [key, value] of Object.entries(DEFAULT_APP_SETTINGS)) {
    await db.insert(appSettings).values({ key, value }).onConflictDoNothing();
  }
}

export async function ensureDefaultWallets(db: Db): Promise<void> {
  for (const holderName of WALLET_HOLDERS) {
    const existing = await db
      .select({ id: wallets.id })
      .from(wallets)
      .where(eq(wallets.holderName, holderName))
      .limit(1);
    if (existing.length === 0) {
      await db.insert(wallets).values({
        holderName,
        channel: DEFAULT_WALLET_CHANNEL,
        initialBalance: 0,
      });
    }
  }
}

export async function seedDatabase(db: Db): Promise<void> {
  await seedAppSettings(db);
  await ensureDefaultWallets(db);
}

if (import.meta.main) {
  const db = getDb();
  await seedDatabase(db);
  await closeDb();
  console.log("Seed database selesai.");
}
