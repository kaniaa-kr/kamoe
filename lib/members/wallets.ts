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
      "Pilih kantong kas sebelum menyimpan pembayaran.",
    );
  }

  if (input.walletHolder && !WALLET_HOLDERS.includes(input.walletHolder)) {
    throw new MemberError(
      400,
      "INVALID_WALLET",
      "Kantong kas tidak dikenali. Pilih salah satu kantong yang tersedia.",
    );
  }

  const [wallet] = input.walletId
    ? await executor.select().from(wallets).where(eq(wallets.id, input.walletId)).limit(1)
    : await executor
        .select()
        .from(wallets)
        .where(eq(wallets.holderName, input.walletHolder as WalletHolder))
        .limit(1);

  if (!wallet) {
    throw new MemberError(400, "INVALID_WALLET", "Kantong kas yang dipilih tidak ditemukan.");
  }

  if (!wallet.isActive) {
    throw new MemberError(400, "INACTIVE_WALLET", "Kantong kas yang dipilih sedang tidak aktif.");
  }

  return wallet;
}
