import type { Db } from "./index";

/**
 * Subset operasi database yang dipakai bersama oleh koneksi utama maupun
 * transaksi Drizzle (`tx`). Dengan tipe struktural ini, service bisnis dapat
 * dijalankan baik di dalam maupun di luar `db.transaction()`.
 */
export type DbExecutor = Pick<Db, "select" | "insert" | "update" | "delete">;
