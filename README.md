# Katalog Motor Honda & Simulasi Kredit (`katalog-honda-CSM1`)

Aplikasi web statis untuk katalog motor Honda, pilihan varian warna, kalkulator simulasi kredit berbasis pricelist resmi, CTA WhatsApp, tombol salin ringkasan simulasi, serta panel admin untuk pengelolaan unit, skema kredit, dan sinkronisasi opsional ke Google Sheets via Google Apps Script.

## Struktur File

- `index.html` — Halaman katalog publik & kalkulator simulasi kredit (responsif desktop & mobile, tombol **Salin Simulasi**, CTA WhatsApp, menu mobile drawer).
- `admin.html` — Dashboard admin untuk CRUD unit, sembunyikan/tampilkan visibilitas unit (`hidden`), upload/URL foto dengan penjaga kuota `localStorage`, edit & ekspor/impor CSV skema kredit, pengaturan nomor WhatsApp & copywriting, serta sinkronisasi Google Apps Script.
- `credit-seed.js` — Data pricelist awal (64 model Honda lengkap dengan skema uang muka dan tenor `11, 17, 23, 29, 35, 47` bulan).
- `config.js` — Konfigurasi opsional endpoint Google Apps Script bersama untuk seluruh pengunjung.
- `apps-script/Code.gs` — Template Google Apps Script Web App (`doGet` & `doPost`) untuk Google Sheets (termasuk kolom ke-8 `hidden` yang backward-compatible dengan sheet `Units` 7 kolom).

## Mode Penggunaan Lokal / Offline

1. Buka `index.html` langsung di browser (atau jalankan lewat static server lokal seperti Live Server / GitHub Pages).
2. Buka `admin.html` untuk mengubah harga, unit, skema kredit, judul, dan nomor WhatsApp sales.
3. Tanpa konfigurasi backend apa pun, semua data tetap aman berjalan menggunakan `localStorage` dan `credit-seed.js`.

> **Penting sebelum dipakai jualan:**
> - Ganti nomor WhatsApp default (`6281234567890`) di `admin.html` -> **Pengaturan Web** agar mengarah ke nomor WhatsApp sales resmi.
> - `credit-seed.js` saat ini memakai gambar placeholder (`placehold.co`). Untuk banyak foto asli, disarankan memakai URL gambar/folder statis (misalnya `assets/images/...`) agar kuota `localStorage` (~5 MB) dan batas sel Google Sheets (50.000 karakter) tidak penuh.

---

## Cara Deploy Google Apps Script + Google Sheets (Sinkronisasi Lintas Perangkat)

Jika ingin perubahan di `admin.html` langsung terlihat oleh calon pembeli di HP/perangkat lain:

1. **Buat Google Spreadsheet baru** (misalnya beri nama `Database Katalog Honda`).
2. Di Spreadsheet, buka menu **Extensions -> Apps Script**.
3. Hapus kode bawaan di `Code.gs`, lalu salin seluruh isi file [`apps-script/Code.gs`](apps-script/Code.gs) ke editor Apps Script dan simpan (**Ctrl+S**).
4. **(Opsional tapi disarankan) Pasang Token/PIN Admin:**
   - Di Apps Script, buka **Project Settings** (ikon roda gigi) -> **Script properties** -> **Add script property**.
   - Property: `ADMIN_TOKEN`
   - Value: isi token/PIN rahasia Anda (misalnya `csm1-admin-2026`).
5. **Deploy sebagai Web App:**
   - Klik **Deploy -> New deployment**.
   - Pilih type **Web app**.
   - **Execute as:** `Me`
   - **Who has access:** `Anyone`
   - Klik **Deploy**, beri izin akses ke Google Sheets, lalu salin URL Web App yang berakhiran `/exec`.
6. **Hubungkan di `admin.html`:**
   - Buka `admin.html` -> menu **Integrasi Database**.
   - Tempel URL `/exec` ke kolom **URL Web App (Endpoint)** dan isi **Token / PIN Admin** jika tadi dipasang.
   - Klik **Simpan Endpoint** -> **Test Koneksi** -> **Publish ke GAS** untuk mengisi Google Sheets pertama kali dengan 64 model pricelist.
7. **Aktifkan penarikan otomatis di `index.html` untuk semua pengunjung:**
   - Tempel URL `/exec` ke properti `gasEndpoint` di [`config.js`](config.js) lalu deploy/commit ke hosting statis (misalnya GitHub Pages), **atau** bagikan tautan dengan parameter `?gas=URL_EXEC_ANDA`.
   - Jika endpoint belum diisi atau sedang offline, `index.html` otomatis memakai cache `localStorage` dan `credit-seed.js` tanpa error.

## Visibilitas Unit (`hidden`) & Kompatibilitas Sheet Lama

- Di `admin.html` -> **Katalog Unit**, setiap unit memiliki properti boolean `hidden` (default `false`), badge status (`Tampil` / `Disembunyikan`), tombol cepat **Sembunyikan / Tampilkan**, checkbox di modal tambah/edit unit, filter (`Semua` / `Tampil` / `Disembunyikan`), serta ringkasan jumlah unit tampil vs disembunyikan.
- Unit dengan `hidden: true` tidak tampil di katalog kartu, pencarian, reset filter, maupun dropdown kalkulator kredit (`#inputMotor`) di `index.html`, namun tetap tersimpan di admin dan skema kredit.
- Di `apps-script/Code.gs`, status `hidden` disimpan di **kolom ke-8 (`hidden`)** pada sheet `Units`. Sheet lama yang baru memiliki 7 kolom tetap aman terbaca sebagai `hidden: false`, dan saat **Publish ke GAS** berikutnya header kolom ke-8 akan ditambahkan otomatis.
