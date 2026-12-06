import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  date,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

/**
 * Skema database final sesuai PRD v6.0 Bagian 5.
 * Kolom, tipe, default, dan constraint tidak boleh menyimpang tanpa revisi PRD.
 */

export const appSettings = pgTable("app_settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow(),
});

export const wallets = pgTable("wallets", {
  id: uuid("id").primaryKey().defaultRandom(),
  holderName: text("holder_name").notNull(),
  channel: text("channel").notNull(),
  initialBalance: bigint("initial_balance", { mode: "number" }).notNull().default(0),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
});

export const members = pgTable(
  "members",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    role: text("role").notNull(),
    division: text("division"),
    htmStatus: text("htm_status").notNull().default("UNPAID"),
    htmPaidAmount: bigint("htm_paid_amount", { mode: "number" }).notNull().default(0),
    htmPaidAt: date("htm_paid_at", { mode: "string" }),
    htmPaymentMethod: text("htm_payment_method"),
    htmWalletId: uuid("htm_wallet_id").references(() => wallets.id),
    htmReceiptNote: text("htm_receipt_note"),
    excludedFromHtm: boolean("excluded_from_htm").notNull().default(false),
    rabes1Paid: boolean("rabes_1_paid").notNull().default(false),
    rabes2Paid: boolean("rabes_2_paid").notNull().default(false),
    ratekPaid: boolean("ratek_paid").notNull().default(false),
    source: text("source").notNull().default("MANUAL"),
    importBatchId: uuid("import_batch_id"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow(),
  },
  (table) => [
    check("members_role_check", sql`${table.role} IN ('panitia', 'peserta')`),
    check(
      "members_htm_status_check",
      sql`${table.htmStatus} IN ('UNPAID', 'PARTIAL', 'PENDING_VERIFICATION', 'PAID')`,
    ),
    check("members_source_check", sql`${table.source} IN ('IMPORT', 'MANUAL')`),
  ],
);

export const budgetItems = pgTable(
  "budget_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    phaseCode: integer("phase_code").notNull().default(3),
    division: text("division").notNull(),
    itemName: text("item_name").notNull(),
    qty: numeric("qty", { precision: 10, scale: 2, mode: "number" }).notNull(),
    unit: text("unit").notNull(),
    unitPrice: bigint("unit_price", { mode: "number" }).notNull(),
    totalBudget: bigint("total_budget", { mode: "number" }).notNull(),
    source: text("source").notNull().default("IMPORT"),
    importBatchId: uuid("import_batch_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
  },
  (table) => [check("budget_items_source_check", sql`${table.source} IN ('IMPORT', 'MANUAL')`)],
);

export const transactions = pgTable(
  "transactions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    transactionDate: date("transaction_date", { mode: "string" }).notNull(),
    eventDay: text("event_day").notNull().default("Pra-Acara"),
    type: text("type").notNull(),
    division: text("division").notNull(),
    memberId: uuid("member_id").references(() => members.id),
    paymentType: text("payment_type"),
    receiptCode: text("receipt_code").unique(),
    receiptImageUrls: jsonb("receipt_image_urls")
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    walletId: uuid("wallet_id")
      .notNull()
      .references(() => wallets.id),
    totalAmount: bigint("total_amount", { mode: "number" }).notNull(),
    notes: text("notes"),
    source: text("source").notNull().default("MANUAL"),
    importBatchId: uuid("import_batch_id"),
    isDeleted: boolean("is_deleted").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow(),
  },
  (table) => [
    check(
      "transactions_event_day_check",
      sql`${table.eventDay} IN ('Pra-Acara', 'Hari 1', 'Hari 2', 'Hari 3', 'Pasca-Acara')`,
    ),
    check("transactions_type_check", sql`${table.type} IN ('DEBET', 'KREDIT', 'ADJUSTMENT')`),
    check(
      "transactions_payment_type_check",
      sql`${table.paymentType} IN ('HTM', 'RABES_1', 'RABES_2', 'RATEK', 'LAINNYA')`,
    ),
    check("transactions_source_check", sql`${table.source} IN ('IMPORT', 'MANUAL')`),
  ],
);

export const transactionItems = pgTable("transaction_items", {
  id: uuid("id").primaryKey().defaultRandom(),
  transactionId: uuid("transaction_id")
    .notNull()
    .references(() => transactions.id, { onDelete: "cascade" }),
  budgetItemId: uuid("budget_item_id").references(() => budgetItems.id),
  description: text("description").notNull(),
  qty: numeric("qty", { precision: 10, scale: 2, mode: "number" }).notNull().default(1),
  unit: text("unit").notNull().default("Buah"),
  unitPrice: bigint("unit_price", { mode: "number" }).notNull(),
  subtotal: bigint("subtotal", { mode: "number" }).notNull(),
});

export const walletTransfers = pgTable(
  "wallet_transfers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    fromWalletId: uuid("from_wallet_id")
      .notNull()
      .references(() => wallets.id),
    toWalletId: uuid("to_wallet_id")
      .notNull()
      .references(() => wallets.id),
    amount: bigint("amount", { mode: "number" }).notNull(),
    transferDate: date("transfer_date", { mode: "string" }).notNull(),
    notes: text("notes"),
    isDeleted: boolean("is_deleted").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow(),
  },
  (table) => [
    check("wallet_transfers_amount_check", sql`${table.amount} > 0`),
    check(
      "wallet_transfers_distinct_wallets_check",
      sql`${table.fromWalletId} <> ${table.toWalletId}`,
    ),
  ],
);

export const auditLogs = pgTable("audit_logs", {
  id: uuid("id").primaryKey().defaultRandom(),
  actor: text("actor").notNull().default("BENDAHARA"),
  source: text("source").notNull().default("MANUAL"),
  entityType: text("entity_type").notNull(),
  entityId: uuid("entity_id").notNull(),
  action: text("action").notNull(),
  payload: jsonb("payload"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
});

export type AppSetting = typeof appSettings.$inferSelect;
export type Wallet = typeof wallets.$inferSelect;
export type WalletTransfer = typeof walletTransfers.$inferSelect;
export type Member = typeof members.$inferSelect;
export type BudgetItem = typeof budgetItems.$inferSelect;
export type Transaction = typeof transactions.$inferSelect;
export type TransactionItem = typeof transactionItems.$inferSelect;
export type AuditLog = typeof auditLogs.$inferSelect;
