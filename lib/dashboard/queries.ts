import { desc, eq, inArray } from "drizzle-orm";
import type { Db } from "../db";
import { getAppSettings } from "../db/settings";
import { budgetItems, transactionItems, transactions } from "../db/schema";
import { DIVISIONS } from "../constants";
import { getWalletBalances, type WalletBalance } from "../wallets/balance";

export type CashHealthStatus = "HIJAU" | "KUNING" | "MERAH";

export type DashboardWallet = WalletBalance;

export type DashboardBudgetItem = {
  id: string;
  division: string;
  itemName: string;
  qty: number;
  unit: string;
  unitPrice: number;
  totalBudget: number;
  realization: number;
  remaining: number;
  overbudget: boolean;
};

export type DashboardDivision = {
  division: string;
  totalPagu: number;
  totalRealisasi: number;
  sisaPagu: number;
  items: DashboardBudgetItem[];
};

export type DashboardRecentTransaction = {
  id: string;
  transactionDate: string;
  type: "DEBET" | "KREDIT" | "ADJUSTMENT";
  division: string;
  receiptCode: string | null;
  totalAmount: number;
  description: string;
};

export type DashboardData = {
  activePhaseCode: string;
  kasRiil: number;
  sisaPagu: number;
  simulationBalance: number;
  status: CashHealthStatus;
  statusThreshold: number;
  wallets: DashboardWallet[];
  divisions: DashboardDivision[];
  totalPagu: number;
  totalRealisasi: number;
  overbudgetCount: number;
};

const HEALTH_BUFFER = 500_000;

export async function getRecentTransactions(
  db: Db,
  limit = 5,
): Promise<DashboardRecentTransaction[]> {
  const rows = await db
    .select()
    .from(transactions)
    .where(eq(transactions.isDeleted, false))
    .orderBy(desc(transactions.transactionDate), desc(transactions.createdAt))
    .limit(limit);

  const items =
    rows.length > 0
      ? await db
          .select()
          .from(transactionItems)
          .where(
            inArray(
              transactionItems.transactionId,
              rows.map((row) => row.id),
            ),
          )
      : [];

  return rows.map((row) => {
    const firstItem = items.find((item) => item.transactionId === row.id);
    return {
      id: row.id,
      transactionDate: row.transactionDate,
      type: row.type as DashboardRecentTransaction["type"],
      division: row.division,
      receiptCode: row.receiptCode,
      totalAmount: row.totalAmount,
      description:
        row.notes?.trim() || firstItem?.description || row.division || "Transaksi tanpa keterangan",
    };
  });
}

export function resolveCashHealthStatus(kasRiil: number, sisaPagu: number): CashHealthStatus {
  if (kasRiil >= sisaPagu + HEALTH_BUFFER) return "HIJAU";
  if (kasRiil >= sisaPagu) return "KUNING";
  return "MERAH";
}

export async function getDashboardData(db: Db): Promise<DashboardData> {
  const settings = await getAppSettings(db);
  const phaseCode = Number.parseInt(settings.activePhaseCode, 10);

  const [dashboardWallets, activeTransactions] = await Promise.all([
    getWalletBalances(db),
    db.select().from(transactions).where(eq(transactions.isDeleted, false)),
  ]);

  const budgetRows = Number.isFinite(phaseCode)
    ? await db.select().from(budgetItems).where(eq(budgetItems.phaseCode, phaseCode))
    : [];

  const kreditIds = activeTransactions
    .filter((transaction) => transaction.type === "KREDIT")
    .map((transaction) => transaction.id);

  const kreditItems =
    kreditIds.length > 0
      ? await db
          .select()
          .from(transactionItems)
          .where(inArray(transactionItems.transactionId, kreditIds))
      : [];

  const realizationByBudget = new Map<string, number>();
  for (const item of kreditItems) {
    if (!item.budgetItemId) continue;
    realizationByBudget.set(
      item.budgetItemId,
      (realizationByBudget.get(item.budgetItemId) ?? 0) + item.subtotal,
    );
  }

  const budgetViews: DashboardBudgetItem[] = budgetRows.map((item) => {
    const realization = realizationByBudget.get(item.id) ?? 0;
    return {
      id: item.id,
      division: item.division,
      itemName: item.itemName,
      qty: item.qty,
      unit: item.unit,
      unitPrice: item.unitPrice,
      totalBudget: item.totalBudget,
      realization,
      remaining: Math.max(0, item.totalBudget - realization),
      overbudget: realization > item.totalBudget,
    };
  });

  const divisions: DashboardDivision[] = DIVISIONS.map((division) => {
    const items = budgetViews.filter((item) => item.division === division);
    return {
      division,
      totalPagu: items.reduce((sum, item) => sum + item.totalBudget, 0),
      totalRealisasi: items.reduce((sum, item) => sum + item.realization, 0),
      sisaPagu: items.reduce((sum, item) => sum + item.remaining, 0),
      items,
    };
  });

  const kasRiil = dashboardWallets.reduce((sum, wallet) => sum + wallet.balance, 0);
  const sisaPagu = budgetViews.reduce((sum, item) => sum + item.remaining, 0);

  return {
    activePhaseCode: settings.activePhaseCode,
    kasRiil,
    sisaPagu,
    simulationBalance: kasRiil - sisaPagu,
    status: resolveCashHealthStatus(kasRiil, sisaPagu),
    statusThreshold: HEALTH_BUFFER,
    wallets: dashboardWallets,
    divisions,
    totalPagu: budgetViews.reduce((sum, item) => sum + item.totalBudget, 0),
    totalRealisasi: budgetViews.reduce((sum, item) => sum + item.realization, 0),
    overbudgetCount: budgetViews.filter((item) => item.overbudget).length,
  };
}
