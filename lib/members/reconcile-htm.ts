import { and, eq, inArray } from "drizzle-orm";
import type { Db } from "../db";
import type { DbExecutor } from "../db/executor";
import { getAppSettings } from "../db/settings";
import {
  auditLogs,
  members,
  transactions,
  wallets,
  type Member,
  type Transaction,
  type Wallet,
} from "../db/schema";
import { IMPORT_SOURCE, MANUAL_SOURCE } from "../constants";
import { isIsoDate } from "../dates";
import { htmDescription, insertMemberDebet } from "./debet";
import { syncMemberCache } from "./sync-cache";
import { HTM_PAYMENT_METHODS, type HtmPaymentMethod } from "./constants";

export const RECONCILE_HTM_BATCH_SIZE = 10;
export const RECONCILE_HTM_AUDIT_ACTION = "RECONCILE_HTM_IMPORT";
export const RECONCILE_HTM_DEFAULT_WALLET = "Muni (DANA)";

export type ReconcileHtmRole = "panitia" | "peserta";

export type ReconcileHtmInputRow = {
  name: string;
  role: ReconcileHtmRole;
  transactionDate: string;
  paymentMethod: HtmPaymentMethod;
  walletHolder?: string;
};

export type ReconcileHtmPreviewAction = "create" | "skip-active-htm" | "missing-member";

export type ReconcileHtmPreviewItem = {
  rowNumber: number;
  name: string;
  role: ReconcileHtmRole;
  transactionDate: string;
  paymentMethod: HtmPaymentMethod;
  walletHolder: string;
  walletIsDefault: boolean;
  memberId: string | null;
  hasActiveHtmDebet: boolean;
  action: ReconcileHtmPreviewAction;
};

export type ReconcileHtmTotals = {
  rowCount: number;
  readyCount: number;
  skippedCount: number;
  missingCount: number;
  totalAmount: number;
  readyAmount: number;
  byMethod: Record<HtmPaymentMethod, { count: number; totalAmount: number }>;
  byWallet: Record<string, { count: number; totalAmount: number }>;
};

export type ReconcileHtmPreview = {
  source: string;
  rows: ReconcileHtmPreviewItem[];
  totals: ReconcileHtmTotals;
};

export type ReconcileHtmBatchResult = {
  batchIndex: number;
  rowNumbers: number[];
  attemptedCount: number;
  insertedCount: number;
  skippedCount: number;
  totalAmount: number;
  ok: boolean;
  error?: string;
};

export type ReconcileHtmWriteResult = {
  ok: boolean;
  databaseHost: string;
  databaseName: string;
  batchSize: number;
  batches: ReconcileHtmBatchResult[];
  insertedCount: number;
  insertedTotal: number;
  skippedCount: number;
  byMethod: Record<HtmPaymentMethod, { count: number; totalAmount: number }>;
  byWallet: Record<string, { count: number; totalAmount: number }>;
  failedBatch?: ReconcileHtmBatchResult;
  error?: string;
};

export type ReconcileHtmWriteOptions = {
  confirm: boolean;
  batchSize?: number;
  source?: string;
  defaultWalletHolder?: string;
  expectedRowCount?: number;
  expectedTotalAmount?: number;
  databaseUrl?: string;
};

export class ReconcileHtmError extends Error {
  constructor(
    message: string,
    readonly rowNumber?: number,
  ) {
    super(message);
    this.name = "ReconcileHtmError";
  }
}

type MemberLookup = {
  byName: Map<string, Member>;
  duplicates: Set<string>;
};

function normalizeName(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}

function parseCsvLine(line: string): string[] {
  const values: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let index = 0; index < line.length; index += 1) {
    const character = line[index];
    if (inQuotes) {
      if (character === '"') {
        if (line[index + 1] === '"') {
          current += '"';
          index += 1;
        } else {
          inQuotes = false;
        }
      } else {
        current += character;
      }
    } else if (character === '"') {
      inQuotes = true;
    } else if (character === ",") {
      values.push(current);
      current = "";
    } else {
      current += character;
    }
  }

  values.push(current);
  return values;
}

export function parseReconcileHtmCsv(content: string): ReconcileHtmInputRow[] {
  const lines = content
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .filter((line) => line.trim() !== "");

  if (lines.length === 0) {
    throw new ReconcileHtmError("CSV rekonsiliasi HTM kosong.");
  }

  const header = parseCsvLine(lines[0]).map((value) => value.trim().toLowerCase());
  const required = ["nama", "kelompok", "tanggal", "metode", "dompet"] as const;
  for (const column of required) {
    if (!header.includes(column)) {
      throw new ReconcileHtmError(`Kolom CSV "${column}" tidak ditemukan.`);
    }
  }

  const columnIndex = (name: string) => header.indexOf(name);
  const rows: ReconcileHtmInputRow[] = [];

  for (let lineIndex = 1; lineIndex < lines.length; lineIndex += 1) {
    const values = parseCsvLine(lines[lineIndex]);
    const rowNumber = lineIndex + 1;
    const name = values[columnIndex("nama")]?.trim() ?? "";
    const roleText = values[columnIndex("kelompok")]?.trim().toLowerCase() ?? "";
    const transactionDate = values[columnIndex("tanggal")]?.trim() ?? "";
    const methodText = values[columnIndex("metode")]?.trim().toLowerCase() ?? "";
    const walletHolder = values[columnIndex("dompet")]?.trim() ?? "";

    if (!name) {
      throw new ReconcileHtmError(`Nama kosong pada baris CSV ${rowNumber}.`, rowNumber);
    }
    if (roleText !== "panitia" && roleText !== "peserta") {
      throw new ReconcileHtmError(
        `Kelompok "${roleText}" tidak dikenali pada baris CSV ${rowNumber}.`,
        rowNumber,
      );
    }
    if (!isIsoDate(transactionDate)) {
      throw new ReconcileHtmError(
        `Tanggal "${transactionDate}" tidak valid pada baris CSV ${rowNumber}.`,
        rowNumber,
      );
    }
    if (methodText !== "cash" && methodText !== "transfer") {
      throw new ReconcileHtmError(
        `Metode "${methodText}" tidak dikenali pada baris CSV ${rowNumber}.`,
        rowNumber,
      );
    }

    rows.push({
      name,
      role: roleText,
      transactionDate,
      paymentMethod: methodText === "cash" ? "Cash" : "Transfer",
      walletHolder: walletHolder || RECONCILE_HTM_DEFAULT_WALLET,
    });
  }

  return rows;
}

export function databaseHostInfo(rawUrl: string | undefined): {
  host: string;
  database: string;
} {
  if (!rawUrl) {
    throw new ReconcileHtmError("DATABASE_URL kosong. Penulisan rekonsiliasi dibatalkan.");
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new ReconcileHtmError("DATABASE_URL tidak valid. Penulisan rekonsiliasi dibatalkan.");
  }

  return {
    host: parsed.hostname.toLowerCase(),
    database: parsed.pathname.replace(/^\/+/, "").split("/")[0] ?? "",
  };
}

export function assertLocalDatabaseUrl(rawUrl: string | undefined): {
  host: string;
  database: string;
} {
  const info = databaseHostInfo(rawUrl);
  const host = info.host;
  const localHosts = new Set(["localhost", "127.0.0.1", "::1", "0.0.0.0"]);

  if (host.includes("supabase") || host.includes("pooler")) {
    throw new ReconcileHtmError(
      `Database ${host} terdeteksi sebagai database production. Penulisan dibatalkan.`,
    );
  }
  if (!localHosts.has(host) && !host.endsWith(".local")) {
    throw new ReconcileHtmError(
      `Host database ${host} bukan host lokal/test. Penulisan rekonsiliasi dibatalkan.`,
    );
  }
  if (!info.database) {
    throw new ReconcileHtmError("Nama database pada DATABASE_URL kosong. Penulisan dibatalkan.");
  }

  return info;
}

async function loadImportMembers(executor: DbExecutor): Promise<MemberLookup> {
  const rows = await executor.select().from(members).where(eq(members.source, IMPORT_SOURCE));
  const byName = new Map<string, Member>();
  const duplicates = new Set<string>();

  for (const member of rows) {
    const key = normalizeName(member.name);
    if (byName.has(key)) {
      duplicates.add(key);
      continue;
    }
    byName.set(key, member);
  }

  return { byName, duplicates };
}

async function loadActiveHtmMemberIds(executor: DbExecutor): Promise<Set<string>> {
  const rows = await executor
    .select({ memberId: transactions.memberId })
    .from(transactions)
    .where(
      and(
        eq(transactions.type, "DEBET"),
        eq(transactions.paymentType, "HTM"),
        eq(transactions.isDeleted, false),
      ),
    );

  return new Set(
    rows
      .map((row) => row.memberId)
      .filter((memberId): memberId is string => typeof memberId === "string"),
  );
}

async function hasActiveHtmDebet(executor: DbExecutor, memberId: string): Promise<boolean> {
  const [row] = await executor
    .select({ id: transactions.id })
    .from(transactions)
    .where(
      and(
        eq(transactions.memberId, memberId),
        eq(transactions.type, "DEBET"),
        eq(transactions.paymentType, "HTM"),
        eq(transactions.isDeleted, false),
      ),
    )
    .limit(1);
  return Boolean(row);
}

async function resolveWalletByHolder(executor: DbExecutor, walletHolder: string): Promise<Wallet> {
  const [wallet] = await executor
    .select()
    .from(wallets)
    .where(eq(wallets.holderName, walletHolder))
    .limit(1);

  if (!wallet) {
    throw new ReconcileHtmError(`Dompet "${walletHolder}" tidak ditemukan.`);
  }
  if (!wallet.isActive) {
    throw new ReconcileHtmError(`Dompet "${walletHolder}" sedang tidak aktif.`);
  }
  return wallet;
}

function emptyMethodTotals(): Record<HtmPaymentMethod, { count: number; totalAmount: number }> {
  return {
    Cash: { count: 0, totalAmount: 0 },
    Transfer: { count: 0, totalAmount: 0 },
  };
}

function addMethodTotal(
  totals: Record<HtmPaymentMethod, { count: number; totalAmount: number }>,
  method: HtmPaymentMethod,
  amount: number,
) {
  totals[method].count += 1;
  totals[method].totalAmount += amount;
}

function addWalletTotal(
  totals: Record<string, { count: number; totalAmount: number }>,
  walletHolder: string,
  amount: number,
) {
  const current = totals[walletHolder] ?? { count: 0, totalAmount: 0 };
  current.count += 1;
  current.totalAmount += amount;
  totals[walletHolder] = current;
}

export async function previewHtmReconciliation(
  db: Db,
  rows: ReconcileHtmInputRow[],
  options: { source?: string; defaultWalletHolder?: string } = {},
): Promise<ReconcileHtmPreview> {
  const settings = await getAppSettings(db);
  const amount = settings.htmAmount;
  const defaultWalletHolder = options.defaultWalletHolder ?? RECONCILE_HTM_DEFAULT_WALLET;
  const { byName, duplicates } = await loadImportMembers(db);
  const activeMemberIds = await loadActiveHtmMemberIds(db);

  const items: ReconcileHtmPreviewItem[] = rows.map((row, index) => {
    const key = normalizeName(row.name);
    const member = byName.get(key);
    const walletHolder = row.walletHolder?.trim() || defaultWalletHolder;
    const hasActiveHtmDebet = member ? activeMemberIds.has(member.id) : false;

    let action: ReconcileHtmPreviewAction = "create";
    if (!member || duplicates.has(key)) {
      action = "missing-member";
    } else if (hasActiveHtmDebet) {
      action = "skip-active-htm";
    }

    return {
      rowNumber: index + 1,
      name: row.name,
      role: row.role,
      transactionDate: row.transactionDate,
      paymentMethod: row.paymentMethod,
      walletHolder,
      walletIsDefault: walletHolder === defaultWalletHolder,
      memberId: member?.id ?? null,
      hasActiveHtmDebet,
      action,
    };
  });

  const totals: ReconcileHtmTotals = {
    rowCount: rows.length,
    readyCount: items.filter((item) => item.action === "create").length,
    skippedCount: items.filter((item) => item.action === "skip-active-htm").length,
    missingCount: items.filter((item) => item.action === "missing-member").length,
    totalAmount: rows.length * amount,
    readyAmount: items.filter((item) => item.action === "create").length * amount,
    byMethod: emptyMethodTotals(),
    byWallet: {},
  };

  for (const row of rows) {
    addMethodTotal(totals.byMethod, row.paymentMethod, amount);
    addWalletTotal(totals.byWallet, row.walletHolder?.trim() || defaultWalletHolder, amount);
  }

  return {
    source: options.source ?? "reconcile-htm",
    rows: items,
    totals,
  };
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export async function writeHtmReconciliation(
  db: Db,
  rows: ReconcileHtmInputRow[],
  options: ReconcileHtmWriteOptions,
): Promise<ReconcileHtmWriteResult> {
  const emptyResult: ReconcileHtmWriteResult = {
    ok: false,
    databaseHost: "",
    databaseName: "",
    batchSize: options.batchSize ?? RECONCILE_HTM_BATCH_SIZE,
    batches: [],
    insertedCount: 0,
    insertedTotal: 0,
    skippedCount: 0,
    byMethod: emptyMethodTotals(),
    byWallet: {},
  };

  if (!options.confirm) {
    return { ...emptyResult, error: "CONFIRM_REQUIRED" };
  }

  let databaseInfo: { host: string; database: string };
  try {
    databaseInfo = assertLocalDatabaseUrl(options.databaseUrl ?? process.env.DATABASE_URL);
  } catch (error) {
    return { ...emptyResult, error: errorMessage(error) };
  }

  const settings = await getAppSettings(db);
  const amount = settings.htmAmount;
  const defaultWalletHolder = options.defaultWalletHolder ?? RECONCILE_HTM_DEFAULT_WALLET;
  const preview = await previewHtmReconciliation(db, rows, {
    source: options.source,
    defaultWalletHolder,
  });

  if (
    options.expectedRowCount !== undefined &&
    preview.totals.rowCount !== options.expectedRowCount
  ) {
    return {
      ...emptyResult,
      databaseHost: databaseInfo.host,
      databaseName: databaseInfo.database,
      error: `Jumlah baris pratinjau ${preview.totals.rowCount} tidak sama dengan ${options.expectedRowCount}.`,
    };
  }
  if (
    options.expectedTotalAmount !== undefined &&
    preview.totals.totalAmount !== options.expectedTotalAmount
  ) {
    return {
      ...emptyResult,
      databaseHost: databaseInfo.host,
      databaseName: databaseInfo.database,
      error: `Total pratinjau ${preview.totals.totalAmount} tidak sama dengan ${options.expectedTotalAmount}.`,
    };
  }

  const batchSize = Math.max(1, Math.floor(options.batchSize ?? RECONCILE_HTM_BATCH_SIZE));
  const batches: ReconcileHtmBatchResult[] = [];
  const byMethod = emptyMethodTotals();
  const byWallet: Record<string, { count: number; totalAmount: number }> = {};
  let insertedCount = 0;
  let insertedTotal = 0;
  let skippedCount = 0;

  for (let start = 0; start < rows.length; start += batchSize) {
    const batchRows = rows.slice(start, start + batchSize);
    const batchIndex = batches.length + 1;
    const rowNumbers = batchRows.map((_, index) => start + index + 1);
    let attemptedCount = 0;
    let batchInsertedCount = 0;
    let batchSkippedCount = 0;
    let batchTotal = 0;
    const batchByMethod = emptyMethodTotals();
    const batchByWallet: Record<string, { count: number; totalAmount: number }> = {};

    try {
      await db.transaction(async (tx) => {
        const { byName, duplicates } = await loadImportMembers(tx);
        const insertedIds: string[] = [];

        for (let index = 0; index < batchRows.length; index += 1) {
          const row = batchRows[index];
          const rowNumber = start + index + 1;
          const key = normalizeName(row.name);
          attemptedCount += 1;

          if (duplicates.has(key)) {
            throw new ReconcileHtmError(
              `Nama anggota "${row.name}" ambigu karena ada lebih dari satu anggota IMPORT.`,
              rowNumber,
            );
          }

          const member = byName.get(key);
          if (!member) {
            throw new ReconcileHtmError(
              `Anggota IMPORT "${row.name}" tidak ditemukan pada baris ${rowNumber}.`,
              rowNumber,
            );
          }
          if (member.role !== row.role) {
            throw new ReconcileHtmError(
              `Kelompok "${row.role}" untuk ${row.name} tidak sama dengan role anggota "${member.role}".`,
              rowNumber,
            );
          }
          if (!isIsoDate(row.transactionDate)) {
            throw new ReconcileHtmError(
              `Tanggal "${row.transactionDate}" tidak valid untuk ${row.name}.`,
              rowNumber,
            );
          }
          if (!HTM_PAYMENT_METHODS.includes(row.paymentMethod)) {
            throw new ReconcileHtmError(
              `Metode "${row.paymentMethod}" tidak valid untuk ${row.name}.`,
              rowNumber,
            );
          }

          const walletHolder = row.walletHolder?.trim() || defaultWalletHolder;
          const wallet = await resolveWalletByHolder(tx, walletHolder);

          if (await hasActiveHtmDebet(tx, member.id)) {
            batchSkippedCount += 1;
            continue;
          }

          const transaction: Transaction = await insertMemberDebet(tx, {
            member,
            paymentType: "HTM",
            amount,
            description: htmDescription(member),
            walletId: wallet.id,
            transactionDate: row.transactionDate,
            receiptImageUrls: [],
            notes: null,
            auditPayload: {
              action: RECONCILE_HTM_AUDIT_ACTION,
              batchIndex,
              source: options.source ?? null,
              paymentMethod: row.paymentMethod,
            },
          });

          await syncMemberCache(tx, member.id, amount);
          await tx
            .update(members)
            .set({
              htmPaymentMethod: row.paymentMethod,
              htmWalletId: wallet.id,
              updatedAt: new Date(),
            })
            .where(eq(members.id, member.id));

          await tx.insert(auditLogs).values({
            actor: "BENDAHARA",
            source: MANUAL_SOURCE,
            entityType: "MEMBER",
            entityId: member.id,
            action: RECONCILE_HTM_AUDIT_ACTION,
            payload: {
              transactionId: transaction.id,
              memberName: member.name,
              role: member.role,
              amount,
              paymentMethod: row.paymentMethod,
              walletId: wallet.id,
              walletHolder,
              transactionDate: row.transactionDate,
              batchIndex,
              source: options.source ?? null,
            },
          });

          insertedIds.push(transaction.id);
          batchInsertedCount += 1;
          batchTotal += transaction.totalAmount;
          addMethodTotal(batchByMethod, row.paymentMethod, transaction.totalAmount);
          addWalletTotal(batchByWallet, walletHolder, transaction.totalAmount);
        }

        if (insertedIds.length > 0) {
          const persisted = await tx
            .select({ id: transactions.id, totalAmount: transactions.totalAmount })
            .from(transactions)
            .where(inArray(transactions.id, insertedIds));
          const persistedTotal = persisted.reduce((sum, row) => sum + row.totalAmount, 0);

          if (persisted.length !== insertedIds.length || persistedTotal !== batchTotal) {
            throw new ReconcileHtmError(
              `Total batch ${batchIndex} tidak cocok. Diharapkan ${batchTotal}, ditemukan ${persistedTotal}.`,
            );
          }
        }
      });

      const batchResult: ReconcileHtmBatchResult = {
        batchIndex,
        rowNumbers,
        attemptedCount,
        insertedCount: batchInsertedCount,
        skippedCount: batchSkippedCount,
        totalAmount: batchTotal,
        ok: true,
      };
      batches.push(batchResult);
      insertedCount += batchInsertedCount;
      insertedTotal += batchTotal;
      skippedCount += batchSkippedCount;
      for (const method of HTM_PAYMENT_METHODS) {
        byMethod[method].count += batchByMethod[method].count;
        byMethod[method].totalAmount += batchByMethod[method].totalAmount;
      }
      for (const [walletHolder, total] of Object.entries(batchByWallet)) {
        const current = byWallet[walletHolder] ?? { count: 0, totalAmount: 0 };
        current.count += total.count;
        current.totalAmount += total.totalAmount;
        byWallet[walletHolder] = current;
      }
    } catch (error) {
      const failedBatch: ReconcileHtmBatchResult = {
        batchIndex,
        rowNumbers,
        attemptedCount,
        insertedCount: 0,
        skippedCount: 0,
        totalAmount: 0,
        ok: false,
        error: errorMessage(error),
      };
      batches.push(failedBatch);
      return {
        ok: false,
        databaseHost: databaseInfo.host,
        databaseName: databaseInfo.database,
        batchSize,
        batches,
        insertedCount,
        insertedTotal,
        skippedCount,
        byMethod,
        byWallet,
        failedBatch,
        error: errorMessage(error),
      };
    }
  }

  return {
    ok: true,
    databaseHost: databaseInfo.host,
    databaseName: databaseInfo.database,
    batchSize,
    batches,
    insertedCount,
    insertedTotal,
    skippedCount,
    byMethod,
    byWallet,
  };
}
