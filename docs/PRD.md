# Product Requirements Document (PRD) — v6.2 (Sealed — Final)

> **Revisi v6.2 (5 Desember 2026):** Spesifikasi dashboard dan grafik statistik (Bagian 4.9), palet chart, dan klarifikasi filter fase untuk grafik. Tidak ada perubahan skema, rumus saldo, atau Acceptance Test.

> **Revisi v6.1 (5 Desember 2026):** Pemecahan 3 kantong (`Muni (Tunai)`, `Muni (DANA)`, `Riri`), penambahan kolom `wallets.is_active`, penambahan tabel `wallet_transfers` untuk fitur Pindah Saldo / Top Up, perluasan aturan konflik impor ulang `409` ke transaksi `MANUAL` tertaut `member_id` (beserta audit `IMPORT_BATCH` / `CONFLICT`), penambahan AT-12 s.d. AT-16, serta rencana grafik dashboard (Tahap 3).
> **Revisi rev1 (4 Desember 2026):** Nama kerja menjadi `Kamoe`; angka impor file kanonik dikoreksi menjadi **2 transaksi `DEBET`** dan **13 baris item `KREDIT` dalam 11 header**; aturan duplikat `KUITANSI` ditetapkan berbasis grup nota.

**Nama Produk:** KasPARTISI (Sistem Manajemen Keuangan Kepanitiaan PARTISI 2026)
**Nama Kerja:** Kamoe — Kas Moeni PARTISI 2026
**Target Pengguna:** Bendahara Pelaksana (Single-User / Internal Treasurer Tool)
**Fokus Fase:** Outbound + PMKM 2026 (Pelaksanaan 3 Hari: 12–14 Desember 2026)

---

## 1. Latar Belakang & Masalah

Pengelolaan keuangan kepanitiaan PARTISI 2026 saat ini bertumpu pada workbook `PEMBUKUAN PARTISI 2026 .xlsx` yang terpecah ke dalam 21 _sheet_. Menjelang kegiatan **Outbound + PMKM** selama 3 hari penuh pada **12–14 Desember 2026** (56 panitia dan 86 peserta), alur manual tersebut menimbulkan hambatan berikut:

- **Fragmentasi Data:** Bendahara harus berpindah _sheet_ (`Iuran`, `HTM`, `Dana Aman Outbound + PMKM`, `Transparansi Dana Outbound + PM`, `Catatan`) untuk memverifikasi pelunasan dan posisi kas.
- **Input Manual Berulang:** Pencatatan pelunasan HTM Rp85.000/orang dan iuran rapat (Rabes 1, Rabes 2, Ratek @ Rp3.000) dilakukan satu per satu, termasuk pengetikan nama bukti transfer dan kode kuitansi.
- **Ambiguitas Kontrol Anggaran & Pemegang Kas:** Uang kas dipegang oleh dua orang (**Muni** dan **Riri**), sementara satu nota fisik di lapangan sering memuat beberapa item sekaligus sehingga baris Excel kerap mengosongkan kolom tanggal, bidang, atau nomor kuitansi pada baris lanjutan.

---

## 2. Tujuan Produk & Kriteria Keberhasilan

Membangun aplikasi web _mobile-first_ yang menggantikan pencatatan manual Excel selama fase Outbound + PMKM hingga penyusunan LPJ fase tersebut.

- **Zero Re-Entry & Impor Terverifikasi:** Impor `PEMBUKUAN PARTISI 2026 .xlsx` lulus seluruh 16 skenario _Acceptance Test Suite_ (Bagian 6), menghasilkan **56 panitia**, **86 peserta**, **8 bidang** dengan total pagu Dana Aman **Rp2.599.800**, saldo pembuka **Rp2.051.400**, dan saldo berjalan pasca-impor **Rp3.896.900**.
- **Kecepatan Input Lapangan:** Mencatat transaksi baru atau pelunasan anggota memakan waktu di bawah 15 detik.
- **Akurasi & Rekonsiliasi Kas per Dompet:** Saldo sistem dapat direkonsiliasi terpisah untuk ketiga kantong dompet (**`Muni (Tunai)`**, **`Muni (DANA)`**, dan **`Riri`**) dengan selisih `Rp 0` setelah penyesuaian opname.
- **LPJ Siap Ekspor:** Menghasilkan file `.xlsx` dengan struktur kolom, baris penyesuaian, dan ringkasan yang sesuai dengan standar pembukuan PARTISI 2026.

---

## 3. Ruang Lingkup (Scope)

### Dalam Ruang Lingkup (In-Scope — MVP)

1. **Transactional & Safe-Idempotent Excel Importer:** Migrasi data dari _sheet_ `Iuran`, `HTM`, `Dana Aman Outbound + PMKM`, dan `Transparansi Dana Outbound + PM` dengan pengelompokan nota multi-item yang aman, deteksi duplikat ketat, dan pemisahan data `IMPORT` vs `MANUAL`.
2. **Dashboard Kesehatan Kas & Dana Aman (Opsi B — Dana Menyatu):** Pemantauan **Kas Riil** beserta rincian 3 kantong (**`Muni (Tunai)`**, **`Muni (DANA)`**, & **`Riri`**), **Sisa Pagu Belum Terealisasi**, simulasi skenario belanja penuh (_worst-case_), fitur **Rekonsiliasi / Opname Kas per Dompet**, fitur **Pindah Saldo / Top Up** antar-kantong, serta rencana **grafik dashboard (Tahap 3)**.
3. **Manajemen HTM & Iuran Kilat (Transaction-Backed):** Pencarian cepat anggota, pelunasan 1-klik, dukungan pembayaran parsial (`PARTIAL`), penyelesaian status `PENDING_VERIFICATION`, pencatatan transaksi `DEBET` otomatis untuk pelunasan HTM maupun toggle iuran rapat, dan generator teks tagihan WhatsApp.
4. **Buku Kas & Multi-Item Receipt Input:** Pencatatan transaksi `DEBET`/`KREDIT`/`ADJUSTMENT`, penautan item Dana Aman, dukungan satu nota untuk banyak item (_multi-line receipt_), penomoran kuitansi deterministik, dan unggah foto bukti terkompresi.
5. **Export LPJ Excel & Arsip Nota ZIP:** Ekspor workbook `.xlsx` berformat PARTISI 2026 beserta unduhan bundel foto bukti ter-sanitasi.

### Di Luar Ruang Lingkup (Out-of-Scope)

- Multi-user login, _role permission_ lintas divisi, atau portal _self-service_ peserta/panitia.
- Integrasi mutasi bank/payment gateway otomatis.
- Pembukuan terpisah untuk fase **Pembubaran** maupun sheet `Transparansi Dana Keseluruhan`.
- Mode _offline-first_ penuh (aplikasi mengandalkan koneksi internet standar dengan kompresi gambar ringan < 300 KB untuk sinyal lemah).

---

## 4. Aturan Bisnis & Spesifikasi Fungsional

### 4.1. Logika Akuntansi Kas & Dana Aman (Opsi B — Dana Menyatu)

- **Prinsip Dasar:** Seluruh uang kas menyatu dalam dompet pemegang kas (`wallets`). **Dana Aman (Rp2.599.800)** berfungsi sebagai **pagu batas perencanaan belanja (budget cap)** per bidang, **bukan** uang yang dikunci atau dikurangkan dari saldo kas sebelum dibelanjakan. Seluruh filter dashboard dan query pagu membaca `active_phase_code` secara dinamis dari tabel `app_settings`.
- **Definisi Sisa Pagu (Per-Item Floor 0):**
  - `Realisasi Item = SUM(transaction_items.subtotal)` dari transaksi `KREDIT` aktif (`is_deleted = FALSE`) yang tertaut ke `budget_item_id` item tersebut.
  - `Sisa Pagu Belum Terealisasi = SUM(MAX(0, item.total_budget - Realisasi Item))` di seluruh item Dana Aman untuk fase aktif (`phase_code = app_settings.active_phase_code`).
  - **Aturan Penting:** Angka `Sisa Pagu` yang dipakai untuk kalkulasi status kesehatan kas adalah **penjumlahan per-item dengan floor 0**, bukan `Total Pagu Global - Total Realisasi Global`. Perbedaan ini disengaja secara akuntansi agar kelebihan belanja (_overbudget_) pada satu item tidak mengurangi alokasi sisa pagu untuk item lain yang belum dibeli.
  - Badge **"Overbudget"** per item muncul jika `Realisasi Item > item.total_budget`.
- **Metrik Dashboard yang Ditampilkan (Terpisah & Eksplisit):**
  1. **Kas Riil Saat Ini (Actual Cash):** `SUM(wallets.initial_balance) + SUM(DEBET) - SUM(KREDIT) + SUM(ADJUSTMENT)` untuk seluruh transaksi aktif (`is_deleted = FALSE`).
  2. **Sisa Pagu Belum Terealisasi:** Total estimasi sisa rencana belanja dari daftar Dana Aman (dengan aturan _per-item floor 0_).
  3. **Skenario Kas Jika Sisa Pagu Direalisasikan 100% (Worst-Case Simulation):** `Kas Riil Saat Ini - Sisa Pagu Belum Terealisasi`. _Ditampilkan secara eksplisit sebagai kartu simulasi skenario ("Simulasi Skenario Belanja 100%"), bukan saldo kas._
- **Aturan Status Kesehatan Kas (Berdasarkan Rasio Kas Riil vs Sisa Pagu):**
  - **Hijau (Aman):** `Kas Riil >= Sisa Pagu Belum Terealisasi + Rp500.000`.
  - **Kuning (Waspada):** `Sisa Pagu Belum Terealisasi <= Kas Riil < Sisa Pagu Belum Terealisasi + Rp500.000`.
  - **Merah (Kritis — Kas di Bawah Rencana Belanja):** `Kas Riil < Sisa Pagu Belum Terealisasi`.

### 4.2. Saldo Awal & Rekonsiliasi / Opname Kas per Dompet

- **Rekonsiliasi & Validasi Saldo Impor (Mencegah Double-Counting):**
  - Baris pembuka pada _sheet_ `Transparansi Dana Outbound + PM` (`Sisa Dana PARTISI 2 2026` = **Rp2.051.400**) disimpan sebagai `wallets.initial_balance`.
  - Seluruh baris transaksi berikutnya pada _sheet_ tersebut diimpor ke tabel `transactions` (`source = 'IMPORT'`), terdiri dari **2 baris `DEBET`** senilai total **Rp7.100.000** dan **13 baris item `KREDIT`** yang dikelompokkan menjadi **11 header transaksi** senilai total **Rp5.254.500**.
  - Sistem **tidak** menyimpan angka `Rp3.896.900` sebagai saldo statis; angka tersebut dihasilkan otomatis dari query: `initial_balance (2.051.400) + DEBET (7.100.000) - KREDIT (5.254.500) = Rp3.896.900`.
  - **Validasi Layar Konfirmasi Impor:** Bendahara membagi alokasi `initial_balance` **Rp2.051.400** ke 3 kantong: **`Muni (Tunai)`** (`Cash`), **`Muni (DANA)`** (`DANA`, mulai dari `0`), dan **`Riri`** (`Cash`, dikunci tetap `'Cash'`) (default awal: `100%` ke `Muni (Tunai)`, dua kantong lain `Rp0`). **Tombol "Konfirmasi & Simpan Impor" diblokir (disabled) dan menampilkan selisih apabila jumlah ketiganya `!= 2051400`.**
  - **Rumus Saldo per Kantong:** `initial_balance + DEBET − KREDIT + ADJUSTMENT + transfer masuk − transfer keluar` (dihitung dari transaksi & transfer aktif `is_deleted = FALSE`).
- **Fitur Rekonsiliasi / Opname Kas (Per Dompet) & Audit Log:**
  - Form Opname Kas menampilkan input saldo fisik + rekening aktual **secara terpisah untuk masing-masing kantong (`Muni (Tunai)`, `Muni (DANA)`, dan `Riri`)**, beserta perhitungan selisih masing-masing.
  - Untuk setiap dompet yang memiliki `Selisih != 0`, sistem membuat **satu baris transaksi `ADJUSTMENT` terpisah** dengan `wallet_id` dompet tersebut, `total_amount = Selisih` (positif atau negatif), `division = 'Bendahara'`, `receipt_code = NULL`, `member_id = NULL`, `payment_type = NULL`, serta `notes` wajib diisi alasan yang otomatis diawali nama dompet (contoh: `"[Muni (Tunai)] Uang kembalian konsumsi belum tercatat"`).
  - **Aturan Audit Log Opname:** Satu sesi opname menghasilkan **1 log** dengan `entity_type = 'OPNAME_SESSION'`, `entity_id = opname_session_uuid` (UUID baru yang di-generate untuk sesi tersebut), `action = 'OPNAME'`, `source = 'OPNAME'`, dan `payload` berisi ringkasan saldo sistem, saldo aktual, serta selisih seluruh kantong; **DITAMBAH 1 log terpisah** dengan `entity_type = 'TRANSACTION'`, `entity_id = adjustment_transaction.id`, `action = 'CREATE'`, `source = 'OPNAME'` untuk setiap transaksi `ADJUSTMENT` yang dibuat.

- **Fitur Pindah Saldo / Top Up Antar-Kantong (`wallet_transfers`):**
  - Pemindahan dana internal antar-kantong (misalnya dari `Muni (Tunai)` ke `Muni (DANA)`) **wajib** menggunakan tabel `wallet_transfers`, **bukan** transaksi `DEBET`, `KREDIT`, atau `ADJUSTMENT`, agar total pemasukan, total pengeluaran, `Kas Riil Saat Ini`, dan seluruh sheet Export LPJ tidak terkontaminasi.
  - Validasi server wajib menolak (HTTP `400` / `422`) apabila `from_wallet_id` atau `to_wallet_id` tidak ditemukan di `wallets`, memiliki `is_active = FALSE`, `from_wallet_id === to_wallet_id`, `amount <= 0` / bukan bilangan bulat, atau `amount` melebihi saldo kantong asal.
  - Pembatalan transfer dilakukan secara `soft-delete` (`is_deleted = TRUE`) sehingga saldo kedua kantong kembali ke kondisi sebelum transfer. Pembuatan (`CREATE`) dan pembatalan (`DELETE`) wajib dicatat ke `audit_logs` dengan `entity_type = 'WALLET_TRANSFER'` beserta saldo sebelum/sesudah kedua kantong.

### 4.3. Aturan Transaksi (`DEBET`, `KREDIT`, `ADJUSTMENT`), Relasi Member & Pemotongan Pagu

- **Struktur Header & Item:**
  - Setiap transaksi memiliki 1 header (`transactions`) dan **minimal 1 baris detail** (`transaction_items`).
  - `qty` bertipe `NUMERIC(10,2)` dengan validasi minimal `> 0`.
  - **Validasi `unit_price`:** `transaction_items.unit_price` boleh bernilai negatif (`< 0`) **HANYA** untuk transaksi bertipe `'ADJUSTMENT'`. Untuk transaksi `'DEBET'` dan `'KREDIT'`, aplikasi wajib memvalidasi `unit_price >= 0` (diterapkan pada lapisan validasi aplikasi).
  - `subtotal` setiap item dihitung di server: `ROUND(qty * unit_price)`. `transactions.total_amount` dihitung di server: `SUM(transaction_items.subtotal)`.
- **Aturan `event_day` & Mapping Tanggal Kegiatan (3 Hari):**
  - Kegiatan Outbound + PMKM berlangsung selama **3 hari**: **Hari 1 = 12 Desember 2026**, **Hari 2 = 13 Desember 2026**, **Hari 3 = 14 Desember 2026**.
  - Enum `event_day` final: `'Pra-Acara' | 'Hari 1' | 'Hari 2' | 'Hari 3' | 'Pasca-Acara'`.
  - **Aturan Mapping Impor:** Transaksi bertanggal `< 2026-12-12` dipetakan ke `'Pra-Acara'`; tanggal `2026-12-12` ke `'Hari 1'`; tanggal `2026-12-13` ke `'Hari 2'`; tanggal `2026-12-14` ke `'Hari 3'`; dan tanggal `> 2026-12-14` ke `'Pasca-Acara'`.
- **Aturan Kolom `division`, `member_id`, `payment_type` & Detail per Tipe Transaksi:**
  - **`KREDIT` (Pengeluaran):** `division` wajib salah satu dari 8 bidang (`Sekretaris`, `Acara`, `HPDD`, `Perlengkapan`, `Kesehatan`, `Konsumsi`, `Bendahara`, `KKD`). `member_id = NULL`, `payment_type = NULL`. `budget_item_id` opsional (nullable). Jika ditautkan ke `budget_item_id` dan total realisasi melebihi pagu item tersebut, transaksi **tetap diizinkan** namun menampilkan badge peringatan **"Overbudget"**.
  - **`DEBET` (Pemasukan):** `division` **selalu diisi `'Bendahara'`**. Wajib memiliki 1 baris `transaction_items` dengan `budget_item_id = NULL`. Pembagian relasi anggota:
    - **Pelunasan HTM:** `member_id` terisi UUID anggota, `payment_type = 'HTM'`, `description = "HTM [Panitia|Peserta] - [Nama Member]"`.
    - **Iuran Rapat:** `member_id` terisi UUID anggota, `payment_type` bernilai `'RABES_1'`, `'RABES_2'`, atau `'RATEK'`, `description = "Iuran [RABES_1|RABES_2|RATEK] - [Nama Member]"`.
    - **Pemasukan Lainnya (dana fakultas, dll.):** `member_id = NULL`, `payment_type = 'LAINNYA'`.
  - **`ADJUSTMENT` (Penyesuaian Opname):** `division` **selalu diisi `'Bendahara'`**, `member_id = NULL`, `payment_type = NULL`, `budget_item_id = NULL`, memiliki 1 baris `transaction_items` dengan `description = "Penyesuaian Opname: [notes]"`, `qty = 1`, `unit = 'Penyesuaian'`, `unit_price = total_amount`, dan `subtotal = total_amount`.
  - **Pemisahan `wallet_transfers` (Pindah Saldo / Top Up):** Pemindahan saldo antar-kantong tidak boleh dicatat sebagai `DEBET`, `KREDIT`, maupun `ADJUSTMENT`; pemindahan hanya dicatat pada `wallet_transfers`, tidak memengaruhi total pemasukan/pengeluaran maupun `Kas Riil`, dan tidak muncul di sheet Export LPJ mana pun.

### 4.4. Format Penomoran Kuitansi Deterministik & Immutable

- **Cakupan Kode:**
  - Untuk transaksi `KREDIT` baru yang dibuat di aplikasi (`source = 'MANUAL'`), sistem menghasilkan kode otomatis `Nota [Bidang] [KodeFase].[NomorUrut]` (kecuali bendahara mengaktifkan toggle _"Input Nomor Nota Manual"_).
  - Untuk transaksi `KREDIT` hasil impor (`source = 'IMPORT'`), `receipt_code` diisi dari kolom `KUITANSI` pada Excel jika ada, atau `NULL` jika pada Excel kosong. **Jika bendahara mengedit transaksi `KREDIT` hasil impor yang `receipt_code`-nya `NULL`, sistem tidak men-generate kode secara otomatis (tetap `NULL`), namun bendahara dapat mengisinya lewat toggle _"Input Nomor Nota Manual"_.**
  - Transaksi `DEBET` dan `ADJUSTMENT` **selalu** memiliki `receipt_code = NULL`.
- **Kode Fase & Urutan:** Dibaca dinamis dari `app_settings.active_phase_code` (default: `'3'`). `[NomorUrut]` diambil dari `MAX(NomorUrut)` pada `division` dan fase yang sama (termasuk `is_deleted = TRUE`) lalu ditambah `+ 1`, berjalan terus sepanjang acara tanpa reset harian.
- **Concurrency & Retry Policy:** Pembangkitan `receipt_code` dijalankan dengan mekanisme _retry_ hingga maksimal **3 kali** jika terjadi bentrok `UNIQUE` constraint. Apabila seluruh 3 percobaan gagal, API mengembalikan **HTTP `409 Conflict`** dengan pesan `"Gagal generate nomor nota, coba lagi"`.
- **Immutability:** Setelah tersimpan, `receipt_code` bersifat **immutable** dan tidak pernah di-renumber saat transaksi di-soft-delete.

### 4.5. Spesifikasi Impor Excel (`PEMBUKUAN PARTISI 2026 .xlsx`)

- **Mode Eksekusi & Idempotensi Aman (Opsi A — Strict Block on Manual Conflict):**
  - Berjalan dalam satu transaksi database penuh (_all-or-nothing_).
  - Setiap data hasil impor ditandai `source = 'IMPORT'` dan `import_batch_id`.
  - **Aturan Impor Ulang:** Sistem hanya mengganti baris lama berstatus `source = 'IMPORT'` dan mempertahankan seluruh baris `source = 'MANUAL'`. **Jika sudah terdapat transaksi aktif (`is_deleted = FALSE`) berstatus `source = 'MANUAL'` yang tertaut ke data hasil impor — baik mereferensikan `budget_item_id` hasil impor maupun mereferensikan `member_id` hasil impor (termasuk `DEBET` pelunasan HTM dan `DEBET` iuran rapat `RABES_1`/`RABES_2`/`RATEK`) — impor ulang diblokir dengan HTTP `409 Conflict` tanpa mengubah data apa pun**, disertai daftar transaksi penghalang (`{ id, tanggal, deskripsi, jumlah }`) untuk ditampilkan di UI `/import` dan dicatat ke `audit_logs` (`entity_type = 'IMPORT_BATCH'`, `action = 'CONFLICT'`, `source = 'IMPORT'`, sebagai penambahan dibanding v6.0).
- **Urutan Operasi Wajib & Sanitasi Data Kotor per Sheet:**
  - **Urutan Eksekusi Mutlak:** **(1) Skip baris kunci kosong**, **(2) _Forward-fill_ `TANGGAL` dan `BIDANG`**, **(3) Evaluasi _grouping_ multi-item dan validasi duplikat**.
  1. **Rule Umum Baris Kosong:** Sebuah baris hanya valid diproses jika kolom kunci utamanya (`NAMA` pada `Iuran`/`HTM`, atau `URAIAN` pada `Dana Aman`/`Transparansi`) **tidak kosong**. Baris kosong wajib di-skip **sebelum** menjalankan logika _forward-fill_.
  2. **Sheet `Iuran`:**
     - Header baris ke-4 (`index 3`): `NO` (`1`), `NAMA` (`2`), `BIDANG` (`3`), serta kolom fase Outbound + PMKM: `RABES 1` (`10`), `RABES 2` (`11`), `RATEK` (`12`). Ambil baris panitia No. `1..56`. Nilai numerik > 0 → `true`; kosong/`NaN` → `false`.
  3. **Sheet `HTM`:**
     - Header baris ke-3 (`index 2`). **Panitia (Kiri):** `NO` (`1`), `TANGGAL` (`2`), `NAMA` (`3`), `HARGA` (`4`), `BUKTI PEMBAYARAN` (`5`), `KETERANGAN` (`6`) untuk `NO` `1..56`. **Peserta (Kanan):** `NO` (`8`), `TANGGAL` (`9`), `NAMA` (`10`), `HARGA` (`11`), `BUKTI PEMBAYARAN` (`12`), `KETERANGAN` (`13`) untuk `NO` `1..86`.
     - **Normalisasi Nominal & Status HTM:**
       - Bersihkan string nominal (`"Rp"`, `.`, `,00` → integer). Ambil `htm_amount` dari konfigurasi (`85000`).
       - Jika `KETERANGAN` berisi nilai numerik `N > 0`: set `htm_paid_amount = N`. Jika `N >= htm_amount`, status = **`PAID`**; jika `0 < N < htm_amount`, status = **`PARTIAL`**.
       - Jika `KETERANGAN` berisi teks `"lunas"` atau `"cash"` (case-insensitive): set `htm_paid_amount` = nilai numerik `HARGA` (atau `htm_amount` jika `HARGA` kosong), status = **`PAID`**.
       - Jika `KETERANGAN` kosong tetapi `BUKTI PEMBAYARAN` tidak kosong (contoh: Peserta No. 79 _Suci Lestari_): set `htm_paid_amount = 0`, status = **`PENDING_VERIFICATION`**.
       - Jika `KETERANGAN` dan `BUKTI PEMBAYARAN` keduanya kosong: set `htm_paid_amount = 0`, status = **`UNPAID`**.
  4. **Sheet `Dana Aman Outbound + PMKM`:**
     - Header baris ke-4 (`index 3`): `NO` (`1`), `BIDANG` (`2`), `URAIAN` (`3`), `BANYAK` (`4`), `SATUAN` (`5`), `HARGA SATUAN` (`6`), `JUMLAH` (`7`). Abaikan baris subtotal `"Total Dana Aman..."`. Terapkan _forward-fill_ pada `BIDANG` untuk baris valid yang memiliki `URAIAN`.
  5. **Sheet `Transparansi Dana Outbound + PM` (Grouping Ketat & Validasi Duplikat):**
     - Header baris ke-3 (`index 2`): `TANGGAL` (`1`), `BIDANG` (`2`), `URAIAN` (`3`), `BANYAK` (`4`), `SATUAN` (`5`), `HARGA SATUAN` (`6`), `KUITANSI` (`7`), `DEBET` (`8`), `KREDIT` (`9`), `SALDO` (`10`).
     - Setelah langkah (1) skip baris total/kosong dan langkah (2) _forward-fill_ `TANGGAL` dan `BIDANG`:
     - Baris pertama (`URAIAN` mengandung `"Sisa Dana PARTISI 2"`) dipetakan ke `wallets.initial_balance` (**Rp2.051.400**).
     - **Aturan Grouping per Grup Nota:** Baris berurutan (kontigu) yang memiliki nilai `KUITANSI` valid yang sama persis serta `TANGGAL`, `BIDANG`, dan `type` (`KREDIT`) yang sama setelah _forward-fill_ digabung sebagai **1 header transaksi multi-item**; setiap baris menjadi satu `transaction_items`. Baris dengan `KUITANSI` kosong/`'-'` **tidak pernah** digabung dan tetap berdiri sebagai transaksi mandiri dengan `receipt_code = NULL` (contoh baris 9, 11, 12, 13, dan 20 pada file kanonik).
     - **Validasi Duplikat `KUITANSI`:** Kode `KUITANSI` valid yang sama boleh muncul pada beberapa baris kontigu hanya jika seluruh baris tersebut membentuk satu grup nota (tanggal, bidang, dan type sama). Jika kode yang sama muncul pada **grup berbeda** — non-kontigu, atau kontigu tetapi `TANGGAL`/`BIDANG`/`type` berbeda — proses impor **selalu melakukan rollback** dan mengembalikan **HTTP `422 Unprocessable Entity`** beserta daftar nomor baris yang duplikat. Tidak ada penggabungan otomatis antar-grup.
     - Pada file `PEMBUKUAN PARTISI 2026 .xlsx`, aturan ini menghasilkan **2 transaksi `DEBET`** (Rp7.100.000) dan **11 header transaksi `KREDIT`** yang memuat **13 baris item** (Rp5.254.500). `Nota Perlengkapan 3.1` (baris 16–17) dan `Nota Perlengkapan 3.2` (baris 18–19) masing-masing menjadi satu header dua item.

### 4.6. Manajemen HTM & Iuran (Single Source of Truth = `transactions`)

- **Sinkronisasi Cache Member:**
  - Kolom `members.htm_paid_amount`, `members.htm_paid_at`, `members.rabes_1_paid`, `members.rabes_2_paid`, dan `members.ratek_paid` adalah **cache** yang wajib dihitung ulang dari tabel `transactions` setiap kali terjadi penambahan, perubahan, atau _soft-delete_ pada transaksi terkait anggota tersebut:
    - `htm_paid_amount = COALESCE(SUM(total_amount), 0)` dari transaksi aktif (`is_deleted = FALSE`) dengan `type = 'DEBET'`, `member_id = member.id`, dan `payment_type = 'HTM'`.
    - `htm_paid_at = MAX(transaction_date)` dari transaksi aktif `HTM` milik anggota tersebut (`NULL` jika belum ada transaksi `HTM`).
    - `htm_status` diperbarui otomatis: `'PAID'` jika `htm_paid_amount >= htm_amount`, `'PARTIAL'` jika `0 < htm_paid_amount < htm_amount`, atau `'UNPAID'` jika `htm_paid_amount = 0`.
    - **Guard eksplisit `PENDING_VERIFICATION`:** jika status saat ini `PENDING_VERIFICATION` dan `htm_paid_amount = 0`, status **tidak boleh** ditimpa menjadi `UNPAID` saat sinkronisasi cache dijalankan.
    - `rabes_1_paid = EXISTS(SELECT 1 FROM transactions WHERE member_id = member.id AND type = 'DEBET' AND payment_type = 'RABES_1' AND is_deleted = FALSE)` (aturan identik untuk `rabes_2_paid` dan `ratek_paid`).
- **Aksi UI & Transaksi Otomatis:**
  - **Pelunasan HTM (Penuh / Parsial):** Bendahara dapat memasukkan nominal bayar (default: sisa kekurangan `htm_amount - htm_paid_amount`), memilih dompet (`Muni`/`Riri`), dan metode bayar. Sistem membuat transaksi `DEBET` dengan `member_id` terisi, `payment_type = 'HTM'`, `division = 'Bendahara'`, lalu menyinkronkan cache member.
  - **Toggle Iuran Rapat (`Rabes 1`, `Rabes 2`, `Ratek`):** Mengaktifkan toggle **WAJIB membuat transaksi `DEBET` baru** dengan nominal dari `app_settings.iuran_amount` (`3000`), `member_id` terisi, `payment_type` sesuai rapat (`'RABES_1'`/`'RABES_2'`/`'RATEK'`), `division = 'Bendahara'`, dan `description = "Iuran [RABES_1|RABES_2|RATEK] - [Nama Member]"`. Menonaktifkan toggle melakukan _soft-delete_ (`is_deleted = TRUE`) pada transaksi iuran terkait dan menyinkronkan ulang cache member.
  - **Penyelesaian `PENDING_VERIFICATION`:** Anggota berstatus `PENDING_VERIFICATION` menampilkan badge kuning + catatan file buktinya (`htm_receipt_note`) dengan tombol **"Konfirmasi Lunas"** (membuat transaksi `DEBET` sebesar `htm_amount`) atau **"Reset ke Belum Bayar"** dengan alasan di `audit_logs`.
- **Smart WhatsApp Reminder:** Menghasilkan teks terformat rapi berisi daftar Panitia belum lunas/parsial HTM, Panitia menunggak Iuran Rapat (merinci Rabes 1/2/Ratek), dan Peserta belum lunas/parsial HTM beserta sisa nominal masing-masing.

### 4.7. Keamanan Akses, Penyimpanan Bukti & Konkurensi

- **Autentikasi PIN Tunggal:** PIN 6 digit disimpan dalam bentuk **hashed (bcrypt/argon2)**. Sesi menggunakan **HTTP-only Secure Cookie** berdurasi **7 hari**. Rate limiting: maksimal 5 percobaan gagal per 15 menit per IP. Seluruh halaman dan API dilindungi middleware auth.
- **Alur, Validasi & Penyimpanan Bukti Foto:**
  - Kompresi di browser via `browser-image-compression` (maksimal **300 KB**, dimensi maks **1280px**, output JPEG/WebP).
  - **Validasi Payload:** `receipt_image_urls` harus berupa array JSON berisi string URL valid; wajib divalidasi setiap kali dibuat atau diperbarui.
  - **Urutan Operasi:** Header transaksi disimpan terlebih dahulu untuk mendapatkan `transaction_id` (dan `receipt_code` jika `KREDIT`), kemudian foto diunggah ke **Supabase Storage / S3 bucket**, lalu kolom `receipt_image_urls` diperbarui. Jika unggah gagal, transaksi tetap tersimpan dengan `receipt_image_urls = []` disertai notifikasi untuk unggah ulang via Edit.
  - **Aturan Path Storage (Menggunakan `app_settings.active_phase_code`):**
    - Transaksi `KREDIT` dengan `receipt_code`: `receipts/phase-{active_phase_code}/KREDIT/{sanitized_receipt_code}_{timestamp}_{index}.jpg`.
    - Transaksi tanpa `receipt_code` (`DEBET`, `ADJUSTMENT`, atau `KREDIT` tanpa kode nota): `receipts/phase-{active_phase_code}/{type}/{transaction_id}_{timestamp}_{index}.jpg`.
- **Konkurensi Dua Tab:** Menggunakan _optimistic concurrency check_ via kolom `updated_at` saat mengedit transaksi atau profil anggota.

### 4.8. Spesifikasi Ekspor LPJ Excel (`.xlsx`) & Arsip Bukti (`.zip`)

- **Nama File Output:** `LPJ_KEUANGAN_OUTBOUND_PMKM_PARTISI_2026_{YYYYMMDD}.xlsx`.
- **Aturan Baris Output:** Hanya menyertakan transaksi aktif (`is_deleted = FALSE`) pada fase aktif (`app_settings.active_phase_code`), diurutkan kronologis berdasarkan `transaction_date ASC, created_at ASC`.
- **Struktur Sheet yang Dihasilkan:**
  1. **`Transparansi Dana Outbound + PMKM`:**
     - Kolom persis: `TANGGAL (DD/MM/YYYY) | BIDANG | URAIAN | BANYAK | SATUAN | HARGA SATUAN | KUITANSI | DEBET | KREDIT | SALDO`.
     - Baris pertama adalah `Sisa Dana PARTISI 2 2026` sebesar `SUM(wallets.initial_balance)`.
     - **Aturan Render Transaksi Multi-Item:** Satu transaksi multi-item ditampilkan sebagai beberapa baris item sesuai urutan `transaction_items`:
       - Kolom `KUITANSI` diisi hanya pada baris **pertama** item transaksi tersebut (kosong pada baris item berikutnya).
       - Kolom **`DEBET` / `KREDIT`** hanya diisi pada baris **terakhir** dari transaksi tersebut (berisi nominal `total_amount`), sedangkan pada baris item sebelumnya dikosongkan agar `SUM(DEBET)` dan `SUM(KREDIT)` di Excel tetap valid.
       - Kolom **`SALDO`** hanya berubah pada baris **terakhir** dari transaksi tersebut; baris item sebelumnya menampilkan nilai `SALDO` yang sama dengan saldo sebelum transaksi dimulai.
     - **Transaksi `ADJUSTMENT`:** Disertakan sebagai baris dengan uraian `"Penyesuaian Opname: [notes]"`, masuk kolom `DEBET` jika nilai positif dan kolom `KREDIT` (nilai absolut) jika negatif, sehingga `SALDO` baris terakhir **pasti sama persis** dengan `Kas Riil Saat Ini` di dashboard.
  2. **`Rincian Biaya Outbound + PMKM`:**
     - **Seluruh baris item dari transaksi bertipe `KREDIT` ditampilkan** pada sheet ini, terlepas dari apakah `budget_item_id` bernilai `NULL` maupun terisi.
     - Transaksi bertipe **`ADJUSTMENT` (baik positif maupun negatif) TIDAK ditampilkan** di sheet ini.
     - Dikelompokkan per 8 Bidang dengan baris subtotal `Total Biaya [Bidang]`.
     - Kolom persis: `NO | TANGGAL | URAIAN | BANYAK | SATUAN | HARGA SATUAN | JUMLAH | KUITANSI`.
     - Bagian bawah mencantumkan ringkasan: `TOTAL DANA YANG DIGUNAKAN`, `PEMASUKAN DARI HMSI/FAKULTAS`, `PEMASUKAN DARI PANITIA`, dan `PEMASUKAN DARI PESERTA`.
  3. **`Rekap HTM & Iuran`:**
     - Kolom persis untuk Panitia: `NO | NAMA | BIDANG | STATUS HTM | NOMINAL DIBAYAR | SISA | TANGGAL BAYAR | METODE | RABES 1 | RABES 2 | RATEK`.
     - Kolom persis untuk Peserta: `NO | NAMA | STATUS HTM | NOMINAL DIBAYAR | SISA | TANGGAL BAYAR | METODE`.
     - Nilai kolom `NOMINAL DIBAYAR` = `htm_paid_amount`; nilai kolom `SISA` = `htm_amount - htm_paid_amount`.
     - Nilai kolom `RABES 1`, `RABES 2`, dan `RATEK` berisi teks **`'Lunas'`** (jika `true`) atau **`'Belum'`** (jika `false`).
- **Spesifikasi Arsip Bukti (`.zip`):**
  - Fungsi sanitasi nama file: ganti spasi dengan `_`, hapus semua karakter selain `[a-zA-Z0-9._-]`, dan ganti titik berurutan (`..`) dengan satu titik.
  - **Cakupan & Penamaan File:**
    - Folder `01_Nota_Pengeluaran/` (transaksi `KREDIT`): `{sanitized_receipt_code}_{YYYY-MM-DD}_{urutan}.jpg` (jika `receipt_code` null, gunakan `KREDIT_{short_id}_{YYYY-MM-DD}_{urutan}.jpg`).
    - Folder `02_Bukti_Pemasukan/` (transaksi `DEBET`): `DEBET_{sanitized_description}_{YYYY-MM-DD}_{urutan}.jpg`.

### 4.9. Dashboard & Grafik Statistik (v6.2)

- **Sumber data dan filter:** Semua grafik memakai filter yang sama dengan Kas Riil (Bagian 4.1): hanya `transactions` dengan `is_deleted = FALSE`. Tabel `transactions` tidak memiliki kolom fase, sehingga filter `active_phase_code` tidak diterapkan pada grafik. `active_phase_code` tetap berlaku untuk pagu (`budget_items`).
- **Yang masuk grafik:** Hanya transaksi `DEBET` (pemasukan) dan `KREDIT` (pengeluaran). Transaksi `ADJUSTMENT` tidak masuk batang maupun donut, dan ditampilkan sebagai total terpisah. Baris `wallet_transfers` tidak pernah masuk grafik.
- **Mode "Per hari":** Sumbu X adalah `transaction_date`. Rentangnya kontinu dari tanggal `DEBET`/`KREDIT` paling awal sampai paling akhir. Tanggal tanpa transaksi bernilai nol. Jika rentang lebih dari 366 hari, grafik menampilkan 366 hari terakhir dan menandai `dailyRangeTruncated = true`. Total tetap dihitung dari seluruh data.
- **Mode "Per tahap acara":** Sumbu X adalah `event_day` dalam urutan tetap `Pra-Acara`, `Hari 1`, `Hari 2`, `Hari 3`, `Pasca-Acara`. Tahap tanpa transaksi bernilai nol.
- **Batang arus kas:** Pemasukan ke atas dengan warna `--chart-1` (`#164E3B`), pengeluaran ke bawah dengan warna `--chart-4` (`#8FCFAE`). Arah batang dan legenda wajib ditampilkan, tidak hanya mengandalkan warna.
- **Donut Pengeluaran:** Dikelompokkan per `transactions.division` untuk transaksi `KREDIT`. Lima bidang teratas ditampilkan. Sisanya digabung menjadi "Bidang lain" dengan warna `--chart-muted`. Irisan bernilai nol tidak ditampilkan.
- **Donut Pemasukan:** Transaksi `DEBET` dikelompokkan sebagai berikut:
  - `HTM panitia`: `payment_type = 'HTM'` dan `members.role = 'panitia'`.
  - `HTM peserta`: `payment_type = 'HTM'` dan `members.role = 'peserta'`.
  - `Iuran rapat`: `payment_type` bernilai `'RABES_1'`, `'RABES_2'`, atau `'RATEK'`.
  - `Lainnya`: `payment_type = 'LAINNYA'`, dan juga `DEBET` `HTM` tanpa anggota.
- **Palet chart:** `--chart-1` `#164E3B`, `--chart-2` `#2F7D5C`, `--chart-3` `#5BA583`, `--chart-4` `#8FCFAE`, `--chart-5` `#C5E6D3`, `--chart-muted` `#D9D4C7`. Warna diambil dari variabel CSS dan tidak ditulis langsung di komponen.
- **Total dan legenda:** Total di tengah donut memakai `font-mono`. Legenda menampilkan nama, persen, dan nominal, diurutkan dari yang terbesar. Jumlah seluruh irisan donut pengeluaran sama dengan `total pengeluaran`, dan jumlah irisan donut pemasukan sama dengan `total pemasukan`.
- **Catatan penyesuaian:** Jika ada transaksi `ADJUSTMENT` aktif, tampilkan di bawah grafik: "Penyesuaian cek kas sebesar Rp … tidak ikut dihitung di grafik." Nilainya adalah jumlah bersih.
- **Identitas kas yang diuji:** `SUM(initial_balance) + SUM(DEBET) − SUM(KREDIT) + SUM(ADJUSTMENT) = Kas Riil Saat Ini`. Pemindahan saldo antar-kantong tidak mengubah sisi mana pun dari persamaan ini.
- **Perhitungan:** Dilakukan di server melalui `getDashboardCharts(db)` di `lib/dashboard/charts.ts`, memakai `GROUP BY`. Tidak ada endpoint API baru.
- **Aksesibilitas:** Setiap grafik memiliki `aria-label` dan ringkasan teks, misalnya "Pengeluaran terbesar: Konsumsi, Rp 1.200.000". Animasi dijalankan sekali saat dimuat dan dinonaktifkan jika `prefers-reduced-motion`.
- **Implementasi:** Grafik memakai `recharts` langsung di `components/dashboard/`. Warna diambil dari `--chart-*` di `globals.css`.
---

## 5. Skema Database Final (Normalized & Auditable)

```sql
-- 1. Konfigurasi Global
CREATE TABLE app_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
-- Seed: ('htm_amount', '85000'), ('iuran_amount', '3000'), ('active_phase_code', '3')

-- 2. Pemegang Kas / Dompet (3 Kantong: Muni (Tunai), Muni (DANA), Riri)
CREATE TABLE wallets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  holder_name TEXT NOT NULL,          -- 'Muni (Tunai)' | 'Muni (DANA)' | 'Riri'
  channel TEXT NOT NULL,              -- 'Cash' | 'DANA'
  initial_balance BIGINT NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 3. Anggota Kepanitiaan (56 Panitia & 86 Peserta)
-- Catatan: htm_paid_amount, htm_paid_at, rabes_1_paid, rabes_2_paid, ratek_paid adalah CACHE
-- yang dihitung ulang otomatis dari tabel transactions (Single Source of Truth).
CREATE TABLE members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('panitia', 'peserta')),
  division TEXT,
  htm_status TEXT NOT NULL DEFAULT 'UNPAID'
    CHECK (htm_status IN ('UNPAID', 'PARTIAL', 'PENDING_VERIFICATION', 'PAID')),
  htm_paid_amount BIGINT NOT NULL DEFAULT 0,
  htm_paid_at DATE,
  htm_payment_method TEXT,            -- 'Cash' | 'Transfer'
  htm_wallet_id UUID REFERENCES wallets(id),
  htm_receipt_note TEXT,
  rabes_1_paid BOOLEAN NOT NULL DEFAULT FALSE,
  rabes_2_paid BOOLEAN NOT NULL DEFAULT FALSE,
  ratek_paid BOOLEAN NOT NULL DEFAULT FALSE,
  source TEXT NOT NULL DEFAULT 'MANUAL' CHECK (source IN ('IMPORT', 'MANUAL')),
  import_batch_id UUID,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 4. Pagu Anggaran (Dana Aman Outbound + PMKM)
CREATE TABLE budget_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  phase_code INT NOT NULL DEFAULT 3,
  division TEXT NOT NULL,
  item_name TEXT NOT NULL,
  qty NUMERIC(10,2) NOT NULL,
  unit TEXT NOT NULL,
  unit_price BIGINT NOT NULL,
  total_budget BIGINT NOT NULL,
  source TEXT NOT NULL DEFAULT 'IMPORT' CHECK (source IN ('IMPORT', 'MANUAL')),
  import_batch_id UUID,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 5. Header Transaksi / Kuitansi
CREATE TABLE transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  transaction_date DATE NOT NULL,
  event_day TEXT NOT NULL DEFAULT 'Pra-Acara'
    CHECK (event_day IN ('Pra-Acara', 'Hari 1', 'Hari 2', 'Hari 3', 'Pasca-Acara')),
  type TEXT NOT NULL CHECK (type IN ('DEBET', 'KREDIT', 'ADJUSTMENT')),
  division TEXT NOT NULL,             -- Wajib 8 bidang untuk KREDIT; selalu 'Bendahara' untuk DEBET/ADJUSTMENT
  member_id UUID NULL REFERENCES members(id),
  payment_type TEXT NULL
    CHECK (payment_type IN ('HTM', 'RABES_1', 'RABES_2', 'RATEK', 'LAINNYA')),
  receipt_code TEXT UNIQUE,           -- Immutable; NULL untuk DEBET, ADJUSTMENT, dan baris impor tanpa kuitansi
  receipt_image_urls JSONB NOT NULL DEFAULT '[]'::jsonb,
  wallet_id UUID NOT NULL REFERENCES wallets(id),
  total_amount BIGINT NOT NULL,       -- Server-calculated: SUM(transaction_items.subtotal) atau nilai ADJUSTMENT
  notes TEXT,
  source TEXT NOT NULL DEFAULT 'MANUAL' CHECK (source IN ('IMPORT', 'MANUAL')),
  import_batch_id UUID,
  is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 6. Detail Baris Item per Transaksi (Multi-Item Support)
CREATE TABLE transaction_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  transaction_id UUID NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
  budget_item_id UUID REFERENCES budget_items(id), -- Nullable untuk non-pagu, DEBET, dan ADJUSTMENT
  description TEXT NOT NULL,
  qty NUMERIC(10,2) NOT NULL DEFAULT 1,
  unit TEXT NOT NULL DEFAULT 'Buah',
  unit_price BIGINT NOT NULL,         -- Validasi aplikasi: >= 0 untuk DEBET/KREDIT; boleh < 0 hanya untuk ADJUSTMENT
  subtotal BIGINT NOT NULL            -- Server-calculated: ROUND(qty * unit_price)
);

-- 7. Pemindahan Saldo Antar-Kantong (Pindah Saldo / Top Up)
CREATE TABLE wallet_transfers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  from_wallet_id UUID NOT NULL REFERENCES wallets(id),
  to_wallet_id UUID NOT NULL REFERENCES wallets(id),
  amount BIGINT NOT NULL CHECK (amount > 0),
  transfer_date DATE NOT NULL,
  notes TEXT,
  is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  CHECK (from_wallet_id <> to_wallet_id)
);

-- 8. Audit Log
-- Untuk sesi opname: 1 log entity_type = 'OPNAME_SESSION' (entity_id = UUID sesi opname baru)
-- + 1 log entity_type = 'TRANSACTION' per transaksi ADJUSTMENT yang dibuat.
-- Penambahan v6.1 dibanding v6.0: entity_type = 'WALLET_TRANSFER', entity_type = 'IMPORT_BATCH', dan action = 'CONFLICT'.
CREATE TABLE audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor TEXT NOT NULL DEFAULT 'BENDAHARA', -- 'BENDAHARA' | 'SYSTEM_IMPORTER'
  source TEXT NOT NULL DEFAULT 'MANUAL',   -- 'MANUAL' | 'IMPORT' | 'OPNAME'
  entity_type TEXT NOT NULL,               -- 'TRANSACTION' | 'MEMBER' | 'WALLET' | 'WALLET_TRANSFER' | 'IMPORT_BATCH' | 'OPNAME_SESSION'
  entity_id UUID NOT NULL,
  action TEXT NOT NULL,                    -- 'CREATE' | 'UPDATE' | 'DELETE' | 'OPNAME' | 'IMPORT' | 'CONFLICT'
  payload JSONB,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
```

---

## 6. Acceptance Test Suite (Gerbang Fase)

| ID    | Skenario                                                | Given                                                                                                                                  | When                                                                                                            | Then                                                                                                                                            | Metrik Lulus                                                                                                                                                                                                                                                                                                                                                                                |
| ----- | ------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AT-01 | Impor file Excel asli (`PEMBUKUAN PARTISI 2026 .xlsx`)  | Database kosong dengan `app_settings` ter-seed (`active_phase_code = '3'`)                                                             | Mengunggah file asli dan mengonfirmasi alokasi `initial_balance = Rp2.051.400`                                  | Seluruh sheet termigrasi transaksional; blok kontigu ber-`KUITANSI` sama dengan tanggal/bidang/type sama tergabung sebagai nota multi-item, sedangkan baris ber-`KUITANSI` kosong tetap transaksi mandiri; tidak ada duplikat `receipt_code` antar-grup | `panitia = 56`, `peserta = 86`, `bidang = 8`, `total_pagu = 2.599.800`, `initial_balance = 2.051.400`, `DEBET = 2 (Rp7.100.000)`, `KREDIT = 13 baris item dalam 11 header (Rp5.254.500)`, `Kas Riil = Rp3.896.900`, duplikat `receipt_code = 0`, tidak ada `event_day = 'Hari 4'`, mapping tanggal: `< 2026-12-12 → 'Pra-Acara'`, `2026-12-12 → 'Hari 1'`, `2026-12-13 → 'Hari 2'`, `2026-12-14 → 'Hari 3'` |
| AT-02 | Impor ulang saat ada transaksi MANUAL tertaut pagu      | Hasil AT-01 terpasang + 1 transaksi `KREDIT source='MANUAL'` tertaut ke `budget_item_id` hasil impor                                   | Mengunggah ulang file Excel pada endpoint `/api/import`                                                         | Proses ditolak sebelum mengubah data apa pun dan mengembalikan daftar transaksi manual yang berkonflik                                          | HTTP `409 Conflict`, daftar transaksi manual tertaut dikembalikan, data lama tidak berubah                                                                                                                                                                                                                                                                                                  |
| AT-03 | Opname kas per dompet dengan selisih                    | Saldo sistem dompet Muni = Rp2.000.000 dan Riri = Rp1.896.900                                                                          | Bendahara input saldo fisik Muni = Rp2.050.000 (+50.000) dan Riri = Rp1.866.900 (-30.000) beserta alasan opname | Terbentuk 2 transaksi `ADJUSTMENT` terpisah per `wallet_id` beserta jejak audit sesi dan transaksi                                              | `ADJUSTMENT created = 2` (+50.000 Muni, -30.000 Riri), Selisih Muni = Rp0, Selisih Riri = Rp0, `audit_logs`: 1 `OPNAME_SESSION` + 2 `TRANSACTION`                                                                                                                                                                                                                                           |
| AT-04 | Buat transaksi KREDIT multi-item & retry kuitansi       | Bidang Konsumsi sudah memiliki `Nota Konsumsi 3.N` hasil impor (N = nomor tertinggi); simulasi bentrok `UNIQUE` pada percobaan pertama | Bendahara menyimpan 1 transaksi `KREDIT` bidang Konsumsi berisi 2 item (Rp100.000 dan Rp50.000)                 | Sistem melakukan retry otomatis, menyimpan 1 header + 2 detail item, dan memotong sisa pagu terkait                                             | `transactions = 1` (`total_amount = 150.000`), `transaction_items = 2`, `receipt_code = 'Nota Konsumsi 3.{N+1}'`, retry sukses ≤3 kali                                                                                                                                                                                                                                                      |
| AT-05 | Pelunasan HTM parsial (`PARTIAL`)                       | Anggota peserta berstatus `UNPAID` (`htm_paid_amount = 0`, `htm_amount = 85.000`)                                                      | Bendahara mencatat pembayaran HTM parsial sebesar Rp30.000 pada tanggal 2026-12-10                              | Tercipta transaksi `DEBET` tertaut `member_id` dan cache status member diperbarui                                                               | `htm_status = 'PARTIAL'`, `htm_paid_amount = 30.000`, Kas Riil bertambah +30.000, `transactions.member_id` terisi, `payment_type = 'HTM'`                                                                                                                                                                                                                                                   |
| AT-06 | Pelunasan sisa HTM menjadi PAID                         | Anggota dari AT-05 (`htm_paid_amount = 30.000`)                                                                                        | Bendahara melunasi sisa Rp55.000 pada tanggal 2026-12-12                                                        | Tercipta transaksi `DEBET` kedua dan cache member terhitung ulang dari seluruh transaksi HTM aktif                                              | `htm_status = 'PAID'`, `htm_paid_amount = 85.000`, Kas Riil bertambah +55.000, `htm_paid_at = '2026-12-12'`                                                                                                                                                                                                                                                                                 |
| AT-07 | Toggle iuran rapat (`RABES_1`)                          | Panitia memiliki `rabes_1_paid = FALSE`                                                                                                | Bendahara mengaktifkan toggle Rabes 1 pada profil panitia                                                       | Sistem membuat transaksi `DEBET` sebesar `app_settings.iuran_amount` (3.000) dan menyinkronkan cache                                            | `transactions.type = 'DEBET'`, `payment_type = 'RABES_1'`, Kas Riil bertambah +3.000, `members.rabes_1_paid = TRUE`                                                                                                                                                                                                                                                                         |
| AT-08 | Ekspor LPJ Excel (`.xlsx`)                              | Terdapat transaksi multi-item dan transaksi `ADJUSTMENT` negatif (-30.000) pada fase aktif                                             | Bendahara mengunduh file LPJ Excel                                                                              | Workbook `.xlsx` terunduh sesuai struktur kolom standar dan aturan rendering baris                                                              | `SALDO` akhir sheet Transparansi = `Kas Riil Saat Ini`; `ADJUSTMENT` absen dari sheet Rincian Biaya; pada transaksi multi-item, `DEBET`/`KREDIT` dan perubahan `SALDO` hanya muncul di baris item terakhir                                                                                                                                                                                  |
| AT-09 | Soft-delete transaksi KREDIT (no renumbering)           | Transaksi `Nota Konsumsi 3.1` tersimpan di database                                                                                    | Bendahara menghapus (soft-delete) `Nota Konsumsi 3.1`, lalu membuat transaksi `KREDIT` baru di bidang Konsumsi  | Nomor kuitansi lama tidak digeser; transaksi baru melanjutkan nomor urut tertinggi berikutnya                                                   | `is_deleted = TRUE` pada `Nota Konsumsi 3.1`, transaksi baru mendapatkan `receipt_code = 'Nota Konsumsi 3.2'`                                                                                                                                                                                                                                                                               |
| AT-10 | Penolakan duplikat `KUITANSI` saat impor Excel          | File Excel dimodifikasi sehingga kode `Nota Sekretaris 3.1` muncul dua kali pada grup nota yang berbeda (non-kontigu, atau kontigu dengan tanggal/bidang/type berbeda) | Mengunggah file Excel tersebut ke endpoint `/api/import`                                                        | Sistem membatalkan seluruh transaksi impor (rollback) dan melaporkan lokasi baris duplikat                                                      | HTTP `422 Unprocessable Entity`, daftar nomor baris duplikat dikembalikan, 0 record baru tersimpan di DB                                                                                                                                                                                                                                                                                    |
| AT-11 | Proteksi `PENDING_VERIFICATION` saat sinkronisasi cache | Anggota berstatus `PENDING_VERIFICATION` dengan `htm_paid_amount = 0` dan 0 transaksi HTM di database                                  | Proses sinkronisasi cache member dijalankan (misalnya saat toggle iuran rapat atau rekalkulasi cache)           | Status `PENDING_VERIFICATION` tetap dipertahankan dan tidak tertimpa menjadi `UNPAID` meskipun `htm_paid_amount = 0`                            | `htm_status = 'PENDING_VERIFICATION'` tetap utuh, `htm_paid_amount = 0`                                                                                                                                                                                                                                                                                                                     |
| AT-12 | Transfer saldo antar-kantong (`wallet_transfers`) & validasi input | Kondisi nyata pasca-impor: ketiga kantong (`Muni (Tunai)`, `Muni (DANA)`, `Riri`) memiliki `is_active = TRUE` secara eksplisit; `Muni (Tunai) = Rp3.896.900`, `Muni (DANA) = Rp0` (`initial_balance = 0`), `Riri = Rp0`, `Kas Riil = Rp3.896.900` | Bendahara mentransfer `Rp500.000` dari `Muni (Tunai)` ke `Muni (DANA)`; juga diuji penolakan saat `asal = tujuan` dan saat `nominal > saldo asal` | Terbentuk 1 baris `wallet_transfers` dan log `audit_logs` dengan payload lengkap; saldo `Muni (Tunai)` dan `Muni (DANA)` berubah tanpa membuat transaksi `DEBET`/`KREDIT`/`ADJUSTMENT`; `Kas Riil` dan LPJ tidak berubah; input tidak valid ditolak | `Muni (Tunai) = Rp3.396.900`, `Muni (DANA) = Rp500.000`, `Kas Riil = Rp3.896.900`, transaksi `DEBET`/`KREDIT`/`ADJUSTMENT` baru = `0`, `audit_logs` (`entity_type = 'WALLET_TRANSFER'`, `action = 'CREATE'`) memuat `from_wallet_id`, `to_wallet_id`, `amount`, `transfer_date`, saldo before/after kedua kantong, `actor`, `notes`; `asal = tujuan` & melebihi saldo ditolak HTTP `400`/`422` |
| AT-13 | Pembatalan (`soft-delete`) transfer saldo | Terdapat 1 transfer aktif `Rp500.000` dari `Muni (Tunai)` ke `Muni (DANA)` hasil AT-12 | Bendahara membatalkan transfer tersebut | Transfer ditandai `is_deleted = TRUE` (bukan SQL `DELETE`), saldo kedua kantong kembali seperti sebelum transfer, dan tercatat di `audit_logs` dengan payload lengkap | `is_deleted = TRUE`, `Muni (Tunai) = Rp3.896.900`, `Muni (DANA) = Rp0`, `Kas Riil = Rp3.896.900`, `audit_logs` (`entity_type = 'WALLET_TRANSFER'`, `action = 'DELETE'`) memuat `from_wallet_id`, `to_wallet_id`, `amount`, `transfer_date`, saldo before/after kedua kantong, `actor`, `notes` |
| AT-14 | Guard ketat `TEST_DATABASE_URL` | Enam konfigurasi berbahaya diuji satu per satu: `(a)` `TEST_DATABASE_URL` kosong, `(b)` `TEST_DATABASE_URL` sama dengan `DATABASE_URL`, `(c)` host mengandung `supabase` (tanpa `pooler`), `(d)` host mengandung `pooler` (tanpa `supabase`), `(e)` nama database tidak mengandung `test`, `(f)` URL tidak valid | Menjalankan `setupTestDatabase()` / `resetTestDatabase()` untuk masing-masing kasus `(a)–(f)` | Guard menolak eksekusi sebelum perintah `CREATE SCHEMA`, `TRUNCATE`, atau `seedDatabase` berjalan | Semua 6 kasus berbahaya `(a)–(f)` melempar error penolakan; `0` perintah destruktif dieksekusi |
| AT-15 | Impor ulang diblokir `409` oleh `DEBET` manual (HTM & iuran rapat) tertaut anggota impor | Hasil AT-01 terpasang; diuji dua kasus terpisah: (1) 1 transaksi `DEBET source='MANUAL'` pelunasan HTM tertaut `member_id` hasil impor, dan (2) 1 transaksi `DEBET source='MANUAL'` iuran rapat (`RABES_1`, `RABES_2`, atau `RATEK`) tertaut `member_id` hasil impor | Mengunggah ulang file Excel ke `/api/import` pada masing-masing kasus | Impor ditolak sebelum mengubah data apa pun, mengembalikan daftar penghalang (`id`, `tanggal`, `deskripsi`, `jumlah`), dan mencatat ke `audit_logs` | HTTP `409 Conflict` pada kedua kasus, daftar penghalang memuat `id`, `tanggal`, `deskripsi`, `jumlah`, `audit_logs` (`entity_type = 'IMPORT_BATCH'`, `action = 'CONFLICT'`, `source = 'IMPORT'`) tercatat, data lama utuh |
| AT-16 | Penolakan transfer dengan kantong tidak valid (`wallet_id` tidak ditemukan atau `is_active = FALSE`) | Database memiliki 3 kantong (`Muni (Tunai)`, `Muni (DANA)`, `Riri`); diuji dua kasus: (1) UUID acak tidak ada di `wallets`, dan (2) kantong dengan `is_active = FALSE` | Mengirim permintaan transfer dengan `from_wallet_id` atau `to_wallet_id` yang tidak terdaftar atau memiliki `is_active = FALSE` | Server menolak permintaan tanpa menyimpan record transfer atau log perubahan saldo | HTTP `400`/`422` pada kedua kasus, `wallet_transfers` tidak bertambah, saldo seluruh kantong tidak berubah |

### Gerbang Fase

Pembagian Acceptance Test ke dalam gerbang fase (Fase 1/2/3) didefinisikan di `AGENTS.md` sebagai aturan eksekusi, bukan di PRD ini. PRD menetapkan bahwa **seluruh 16 AT (AT-01 s.d. AT-16) wajib lulus sebelum aplikasi dinyatakan selesai**.

---

## 7. Perubahan dari v5.0 & v6.0 (Changelog)

### Perubahan pada v6.2 (dari v6.1)

1. **Bagian 4.9 (Dashboard & Grafik Statistik):** Spesifikasi mode "Per hari" dan "Per tahap acara", donut pengeluaran dan pemasukan, catatan penyesuaian, dan palet chart.
2. **Klarifikasi filter fase:** Grafik memakai filter Kas Riil. `active_phase_code` tidak diterapkan karena `transactions` tidak memiliki kolom fase.
3. **Tidak ada perubahan** pada skema, rumus saldo, status kesehatan, Sisa Pagu, atau Acceptance Test AT-01 s.d. AT-16.
4. **Implementasi grafik:** memakai `recharts` langsung. Komponen chart shadcn/ui tidak dipakai karena proyek tidak memiliki `components.json`, sehingga satu-satunya dependency baru adalah `recharts`.

### Perubahan pada v6.1 (dari v6.0)

1. **3 Kantong Dompet & Status Aktif:** Dompet dipecah menjadi 3 kantong pada `wallets` (`Muni (Tunai)` channel `'Cash'`, `Muni (DANA)` channel `'DANA'` mulai dari `0`, dan `Riri` channel `'Cash'` dikunci) serta penambahan kolom `wallets.is_active BOOLEAN NOT NULL DEFAULT TRUE`.
2. **Tabel Baru `wallet_transfers` & Fitur Pindah Saldo / Top Up:** Pemindahan dana antar-kantong dicatat pada `wallet_transfers` dengan soft-delete (`is_deleted = TRUE`), tidak memakai `DEBET`/`KREDIT`/`ADJUSTMENT`, tidak mengubah `Kas Riil`, dan tidak masuk Export LPJ. Rumus saldo per kantong menjadi `initial_balance + DEBET − KREDIT + ADJUSTMENT + transfer masuk − transfer keluar`.
3. **Penambahan Audit Log (dibanding v6.0):** Penambahan `entity_type = 'WALLET_TRANSFER'`, `entity_type = 'IMPORT_BATCH'`, dan `action = 'CONFLICT'` pada `audit_logs` (selaras dengan Bagian 4.5 dan Bagian 5).
4. **Perluasan Aturan Impor Ulang `409`:** Impor ulang memblokir dengan HTTP `409 Conflict` bila terdapat transaksi aktif `source = 'MANUAL'` yang mereferensikan `budget_item_id` atau `member_id` hasil impor (termasuk `DEBET` HTM dan iuran rapat `RABES_1`/`RABES_2`/`RATEK`), mengembalikan daftar penghalang `{ id, tanggal, deskripsi, jumlah }`, dan mencatat `entity_type = 'IMPORT_BATCH'`, `action = 'CONFLICT'` ke `audit_logs`.
5. **Acceptance Test Baru:** Penambahan **AT-12 s.d. AT-16** pada Bagian 6.
6. **Rencana Grafik Dashboard (Tahap 3):** Penambahan ruang lingkup grafik dashboard pada Bagian 3 untuk Tahap 3.

### Perubahan pada v6.0 (dari v5.0)

1. **Tanggal kegiatan:** 4 hari → **3 hari (12–14 Des 2026)**; `event_day` `'Hari 4'` dihapus; mapping tanggal impor ditambahkan.
2. **Relasi member:** `transactions.member_id` dan `transactions.payment_type` ditambahkan; cache member dihitung ulang dari `transactions` (single source of truth).
3. **Iuran rapat:** toggle wajib membuat transaksi `DEBET` (bukan hanya update boolean); nonaktif toggle = soft-delete transaksi.
4. **Status HTM:** status `PARTIAL` ditambahkan; normalisasi nominal fallback `KETERANGAN → HARGA → htm_amount`.
5. **Guard `PENDING_VERIFICATION`:** status tidak boleh tertimpa `UNPAID` saat sinkronisasi cache.
6. **Impor Excel:** urutan operasi wajib (skip → forward-fill → grouping); duplikat `KUITANSI` **antar-grup** → rollback HTTP 422. Kode yang sama pada blok kontigu dengan `TANGGAL`/`BIDANG`/`type` sama merupakan satu nota multi-item dan bukan duplikat.
7. **Grouping multi-item:** blok kontigu ber-`KUITANSI` sama dengan `TANGGAL`/`BIDANG`/`type` sama setelah forward-fill; baris ber-`KUITANSI` kosong tetap menjadi transaksi mandiri `receipt_code = NULL`.
8. **Retry `receipt_code`:** maks 3x → HTTP 409 jika gagal.
9. **Render LPJ multi-item:** `KUITANSI` di baris pertama, `DEBET`/`KREDIT` dan perubahan `SALDO` hanya di baris terakhir.
10. **Rincian Biaya:** semua item `KREDIT` tampil (terlepas `budget_item_id` NULL); `ADJUSTMENT` tidak tampil.
11. **Rekap HTM:** kolom `NOMINAL DIBAYAR`, `SISA`, `RABES 1/2/RATEK` = `'Lunas'`/`'Belum'`.
12. **Audit log opname:** 1 `OPNAME_SESSION` + 1 `TRANSACTION` per `ADJUSTMENT`.
13. **Validasi `unit_price`:** boleh negatif hanya untuk `ADJUSTMENT` (layer aplikasi).
14. **Path storage:** menggunakan `active_phase_code` dinamis; path terpisah untuk transaksi ber-`receipt_code` vs tanpa.
15. **Acceptance Test Suite:** 11 skenario formal (AT-01 s.d. AT-11) + gerbang fase dipindahkan ke `agent.md`.
16. **Revisi rev1:** nama kerja `kamoe`; koreksi angka impor kanonik menjadi 2 `DEBET` dan 13 baris item `KREDIT` dalam 11 header; aturan duplikat `KUITANSI` berbasis grup nota.

---

## Addendum: Penanda "Tidak Wajib HTM" (6 Desember 2026)

**Disetujui oleh:** Kaniaa, 6 Desember 2026.

**Perubahan skema:** Menambahkan kolom `members.excluded_from_htm BOOLEAN NOT NULL DEFAULT FALSE` melalui migrasi Drizzle baru `0002_shiny_darkhawk.sql`. Tidak ada perubahan pada kolom lain dan tidak ada perubahan pada migrasi lama.

**Alasan:** Sebagian anggota tidak diwajibkan membayar HTM karena pengecualian resmi kepanitiaan. Tanpa penanda khusus, anggota tersebut terus muncul sebagai "belum bayar" pada tagihan WhatsApp dan ringkasan, sehingga angka tunggakan menjadi keliru.

**Perilaku:** Nilai default `FALSE` berarti semua anggota yang sudah ada tetap diwajibkan HTM. Anggota dengan `excluded_from_htm = TRUE` tidak masuk teks tagihan WhatsApp dan tidak dihitung sebagai "belum bayar", tetapi tetap tampil di daftar anggota dengan label "Tidak wajib HTM".

**Batas:** Kolom ini tidak mengubah `htm_status`, tidak mengubah `htm_paid_amount`, dan tidak mengubah logika transaksi `DEBET` maupun `syncMemberCache`. Penanda hanya boleh dipasang atau dibatalkan untuk anggota dengan `htm_status = 'UNPAID'` yang belum memiliki transaksi `DEBET` HTM aktif.

Addendum: Tagihan untuk anggota tidak wajib HTM (6 Desember 2026). Anggota dengan excluded_from_htm = TRUE tidak ditagih HTM, tetapi tetap ditagih iuran yang belum dibayar (Rabes 1, Rabes 2, Ratek). Disetujui oleh Kaniaa, 6 Desember 2026.
