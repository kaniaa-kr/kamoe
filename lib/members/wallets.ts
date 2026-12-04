import { eq } from "drizzle-orm";
import type { DbExecutor } from "../db/executor";
import { wallets, type Wallet } from "../db/schema";
import { WALLET_HOLDERS, type WalletHolder } from "../constants";
import { MemberError } from "./errors";

export type WalletInput = {
  walletId?: string;
  walletHolder?: WalletHolder;
};

export async function resolveWallet(executor: DbExecutor, input: WalletInput): Promise<Wallet> {
  if (!input.walletId && !input.walletHolder) {
    throw new MemberError(
      400,
      "WALLET_REQUIRED",
      "Pilih dompet Muni atau Riri sebelum menyimpan pembayaran.",
    );
  }

  if (input.walletHolder && !WALLET_HOLDERS.includes(input.walletHolder)) {
    throw new MemberError(400, "INVALID_WALLET", "Dompet harus salah satu dari Muni atau Riri.");
  }

  const [wallet] = input.walletId
    ? await executor.select().from(wallets).where(eq(wallets.id, input.walletId)).limit(1)
    : await executor
        .select()
        .from(wallets)
        .where(eq(wallets.holderName, input.walletHolder as WalletHolder))
        .limit(1);

  if (!wallet) {
    throw new MemberError(400, "INVALID_WALLET", "Dompet yang dipilih tidak ditemukan.");
  }

  return wallet;
}
