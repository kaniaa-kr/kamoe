-- Rollback struktural untuk migrasi drizzle/0001_tough_goblin_queen.sql
-- JANGAN DIJALANKAN sebelum rollback data (3 kantong -> 2 kantong) selesai dan dipastikan bersih.
-- Catatan: Jangan jalankan ke database produksi tanpa persetujuan eksplisit.

ALTER TABLE "wallet_transfers" DROP CONSTRAINT IF EXISTS "wallet_transfers_from_wallet_id_wallets_id_fk";
ALTER TABLE "wallet_transfers" DROP CONSTRAINT IF EXISTS "wallet_transfers_to_wallet_id_wallets_id_fk";
DROP TABLE IF EXISTS "wallet_transfers";
ALTER TABLE "wallets" DROP COLUMN IF EXISTS "is_active";
