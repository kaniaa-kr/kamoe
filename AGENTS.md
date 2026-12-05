# Project Rules & Tech Stack — KasPARTISI

<!-- Keputusan tambahan: Tabel members dan budget_items pada skema PRD v6.0 Bagian 5 tidak memiliki kolom is_deleted. Untuk mematuhi semangat aturan soft-delete tanpa melanggar larangan mengubah schema tanpa revisi PRD, penghapusan pada members/budget_items DIBLOKIR di layer aplikasi dan setiap upaya penghapusan dicatat ke audit_logs sampai revisi PRD eksplisit disetujui. -->

## Identitas Produk

- **Nama Kerja:** `Kamoe` (K kapital, sesuai `APP_NAME`).
- **Tagline Wajib:** `Kamoe — Kas Moeni PARTISI 2026`.
- **Konstanta Global:** Definisikan `export const APP_NAME = 'Kamoe'` di `lib/constants.ts`.
- **Aturan UI Copy:** `Kamoe` adalah nama aplikasi (selalu diambil dari konstanta `APP_NAME`) dan **tidak pernah** dipakai sebagai kata ganti orang kedua ("kamu").
  - **Contoh Benar:** `"Dashboard Kamoe"`, `"Saldo Kamoe"`, `"Ekspor LPJ Kamoe"`.
  - **Contoh Salah:** `"Kamoe belum opname"`.

## Tech Stack

- **Framework & Bahasa:** Next.js (App Router) + TypeScript (`strict: true`).
- **Runtime & Package Manager:** Bun (`bun install`, `bun run dev`, `bun test`).
- **UI & Styling:** Tailwind CSS dengan komponen ditulis manual (gaya shadcn/ui, tanpa `components.json`). Grafik memakai `recharts`. Desain _mobile-first_, wajib `tabular-nums` pada nominal Rupiah.
- **Database & ORM:** PostgreSQL (Supabase) + Drizzle ORM (**dilarang** mencampur atau menggunakan Prisma).
- **Excel & Arsip:** `exceljs` untuk _parsing_ dan ekspor `.xlsx`, `jszip` untuk pembundelan arsip bukti `.zip`.
- **Validasi:** Zod untuk seluruh validasi input API dan formulir.
- **Autentikasi:** PIN 6 digit tersimpan dalam bentuk _hash_ (`bcrypt`/`argon2`), sesi berbasis HTTP-only Secure Cookie berdurasi 7 hari.

## Source of Truth

- `docs/PRD.md` v6.1 adalah **kontrak eksekusi**, bukan sekadar referensi.
- Jika ditemukan ambiguitas spesifikasi: **berhenti dan tanya**, dilarang berasumsi.
- Jika terjadi konflik antara PRD dengan instruksi pengguna di sesi percakapan: **PRD menang**, kecuali pengguna menyatakan revisi PRD secara eksplisit.
- Skema database pada **PRD Bagian 5 bersifat final**. Segala perubahan skema wajib mendapatkan persetujuan eksplisit dan diikuti pembaruan dokumen ke versi PRD baru.
- **Dilarang** menambahkan fitur, halaman, atau _endpoint_ di luar ruang lingkup (_In-Scope_) PRD v6.1.

## Aturan Implementasi Wajib

1. **Soft-Delete Only:** Seluruh penghapusan transaksi pada `transactions` dan pemindahan saldo pada `wallet_transfers` wajib menggunakan `is_deleted = TRUE` disertai pencatatan ke `audit_logs`. Dilarang keras menjalankan SQL `DELETE` pada `transactions` maupun `wallet_transfers`. Untuk `members` dan `budget_items` (yang tidak memiliki kolom `is_deleted` di PRD v6.1), penghapusan **diblokir di layer aplikasi** dan setiap upaya penghapusan dicatat ke `audit_logs`.
2. **No Hardcode:** Nilai `active_phase_code`, `htm_amount`, dan `iuran_amount` wajib dibaca secara dinamis dari tabel `app_settings`. Tanggal kegiatan **12–14 Desember 2026** wajib didefinisikan sebagai konstanta terpusat di `lib/constants.ts` dan didokumentasikan dengan jelas.
3. **No Swallowed Errors:** Setiap kegagalan API wajib mengembalikan kode status HTTP sesuai PRD (`400`, `409`, `422`) beserta pesan kesalahan yang _actionable_. Dilarang menggunakan blok `catch` kosong.
4. **Validasi & Kalkulasi Server-Side:** Seluruh perhitungan `subtotal`, `total_amount`, `Sisa Pagu`, dan saldo dompet (`wallets`) wajib dihitung di sisi server; nilai kalkulasi dari _client_ tidak pernah dipercaya.
5. **Transaksi Database Atomik:** Seluruh operasi multi-tabel (impor Excel, opname kas, pelunasan HTM, _toggle_ iuran rapat, pembuatan transaksi multi-item) wajib dibungkus dalam satu transaksi database penuh; kegagalan di tengah proses wajib memicu _rollback_ menyeluruh.
6. **Penomoran Kuitansi Deterministik & Immutable:** Pembangkitan `receipt_code` otomatis wajib melakukan _retry_ maksimal **3 kali** jika terjadi bentrok _unique constraint_, lalu mengembalikan **HTTP `409`** jika seluruh percobaan gagal. Setelah tersimpan, `receipt_code` bersifat _immutable_ dan tidak pernah di-_renumber_ saat terjadi _soft-delete_.
7. **Grouping & Duplikat `KUITANSI` saat Impor:** Baris kontigu dengan `KUITANSI` valid yang sama serta `TANGGAL`, `BIDANG`, dan `type` (`KREDIT`) yang sama setelah _forward-fill_ digabung menjadi **1 header transaksi multi-item**. Baris dengan `KUITANSI` kosong/`'-'` tetap berdiri sebagai transaksi mandiri dengan `receipt_code = NULL`. Kode `KUITANSI` yang sama pada **grup berbeda** (non-kontigu, atau kontigu dengan tanggal/bidang/type berbeda) wajib menggagalkan seluruh impor (_rollback_) dengan **HTTP `422`** beserta daftar nomor baris duplikat; dilarang melakukan _auto-merge_ antar-grup.
8. **Guard `PENDING_VERIFICATION`:** Saat menjalankan sinkronisasi ulang _cache_ `members` dari tabel `transactions`, apabila status anggota saat ini adalah `PENDING_VERIFICATION` dan `htm_paid_amount = 0`, status tersebut **tidak boleh** ditimpa menjadi `UNPAID`.
9. **Impor HTM & Iuran Hanya Cache:** Impor _sheet_ `HTM` dan `Iuran` hanya mengisi kolom _cache_ pada `members` (`htm_status`, `htm_paid_amount`, `htm_paid_at`, `rabes_*_paid`, `ratek_paid`). Impor **tidak** membuat transaksi `DEBET` baru; transaksi `DEBET` HTM/iuran hanya dibuat oleh aksi pelunasan atau _toggle_ di aplikasi setelah impor.

## Verification Rule & Gerbang Fase

- **Test-First Workflow:** Tulis berkas pengujian `tests/at-XX.test.ts` sebelum menulis kode implementasi. Pastikan pengujian gagal terlebih dahulu (_red_), lalu tulis kode implementasi hingga seluruh pengujian lulus (_green_).
- **Integritas Fixture Asli:** File `docs/PEMBUKUAN PARTISI 2026 .xlsx` **tidak boleh dimodifikasi** dalam kondisi apa pun. Pengujian **AT-01**, **AT-02**, dan **AT-10** wajib membaca langsung file asli tersebut; dilarang menggunakan _fixture_ sintetis untuk ketiga skenario uji tersebut. Khusus **AT-10**, modifikasi duplikat `KUITANSI` dilakukan pada **salinan sementara** (misalnya di `/tmp`), bukan pada file asli, dan hash file asli wajib diverifikasi tidak berubah.
- **Gerbang Fase (Phase Gates):** Dilarang menandai sebuah fase selesai sebelum `bun test` lulus 100% untuk seluruh _Acceptance Test_ (AT) pada fase tersebut:
  - **Fase 1 (Database, Auth & Excel Importer):** Wajib lulus **AT-01, AT-02, AT-10**.
  - **Fase 2 (Manajemen HTM & Iuran):** Wajib lulus **AT-05, AT-06, AT-07, AT-11**.
  - **Fase 3 (Transaksi Multi-Item, Dashboard, Opname & Ekspor LPJ):** Wajib lulus **AT-03, AT-04, AT-08, AT-09**.
- **Validasi Kualitas per AT:** Setiap kali menyelesaikan satu AT, wajib menjalankan `bun test`, `bun run lint`, dan `bun run format`. Ketiganya harus lulus tanpa _error_ sebelum melanjutkan ke langkah berikutnya.

## Aturan Tambahan

- **Environment Variables:** Seluruh variabel konfigurasi wajib didaftarkan di `.env.example` (`DATABASE_URL`, `TEST_DATABASE_URL`, `PIN_HASH`, `SESSION_SECRET`, `S3_BUCKET`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`, `S3_REGION`, `S3_ENDPOINT`). Dilarang keras melakukan _commit_ file `.env`.
- **Migrasi Database:** Seluruh file migrasi Drizzle wajib di-_commit_ ke repositori. Dilarang mengubah file migrasi yang sudah di-_commit_; setiap perubahan baru harus dibuat sebagai file migrasi baru.
- **Aturan Commit Git:** Buat tepat satu _commit_ untuk setiap AT yang telah lulus seluruh pemeriksaan, dengan pesan _commit_ yang merujuk secara eksplisit pada ID AT terkait (contoh: `feat(import): AT-01 excel importer`).
- **Struktur Folder Wajib:**
  - `app/` — _Routes_, halaman UI, dan _API route handlers_ Next.js App Router.
  - `lib/` — Konstanta (`constants.ts`), koneksi & skema Drizzle (`db/`), modul autentikasi (`auth/`), layanan bisnis, dan skema validasi Zod.
  - `components/` — Komponen antarmuka pengguna (`ui/`).
  - `tests/` — Berkas pengujian otomatis (`at-01.test.ts` s.d. `at-16.test.ts`).
  - `docs/` — Dokumen kontrak (`PRD.md` v6.1) dan _fixture_ Excel asli (`PEMBUKUAN PARTISI 2026 .xlsx`).

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
