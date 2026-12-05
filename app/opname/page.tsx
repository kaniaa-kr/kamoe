import { connection } from "next/server";
import { PageHeader } from "@/components/page-header";
import { getDashboardData } from "@/lib/dashboard/queries";
import { getDb } from "@/lib/db";
import { OpnameClient } from "./opname-client";

export const instant = false;

export const metadata = {
  title: "Cek Kas",
};

export default async function OpnamePage() {
  await connection();
  const data = await getDashboardData(getDb());

  return (
    <div>
      <PageHeader
        title="Cek kas"
        description="Cocokkan uang yang ada dengan saldo menurut aplikasi untuk setiap kantong."
      />

      <OpnameClient
        wallets={data.wallets.map((wallet) => ({
          id: wallet.id,
          holderName: wallet.holderName,
          channel: wallet.channel,
          balance: wallet.balance,
        }))}
      />
    </div>
  );
}
