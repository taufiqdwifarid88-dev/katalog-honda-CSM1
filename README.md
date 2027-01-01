# Katalog Motor Honda & Simulasi Kredit (`katalog-honda-CSM1`)

Aplikasi web statis untuk katalog motor Honda, pilihan varian warna, kalkulator simulasi kredit berbasis pricelist resmi, CTA WhatsApp, tombol salin ringkasan simulasi, serta panel admin untuk pengelolaan unit, skema kredit, dan sinkronisasi opsional ke Google Sheets via Google Apps Script.

## Struktur File

- `index.html` — Halaman katalog publik & kalkulator simulasi kredit (responsif desktop & mobile, tombol **Salin Simulasi**, CTA WhatsApp, menu mobile drawer, fallback URL Google Drive, dan merge foto lokal otomatis dari `image-seed.js`).
- `admin.html` — Dashboard admin untuk CRUD unit, sembunyikan/tampilkan visibilitas unit (`hidden`), upload foto otomatis ke Google Drive via GAS (dengan fallback kompresi lokal bila GAS belum terhubung), edit & ekspor/impor CSV skema kredit, pengaturan nomor WhatsApp & copywriting, serta sinkronisasi Google Apps Script.
- `credit-seed.js` — Data pricelist awal (64 model Honda lengkap dengan skema uang muka dan tenor `11, 17, 23, 29, 35, 47` bulan). **Tidak diubah** oleh pemetaan foto.
- `image-seed.js` — Pemetaan foto produk & varian warna resmi dari `astra-honda.com/product/` ke file lokal di `assets/images/` (hanya mengisi unit/varian yang masih memakai placeholder `placehold.co`, tidak menimpa foto kustom user atau hasil sinkronisasi GAS).
- `assets/images/` — Aset foto produk & varian warna yang dikelompokkan per slug model (`assets/images/<slug-produk>/<slug-varian>.<ext>`) beserta `assets/images/manifest.json`.
- `config.js` — Konfigurasi opsional endpoint Google Apps Script bersama untuk seluruh pengunjung.
- `apps-script/Code.gs` — Template Google Apps Script Web App (`doGet` & `doPost`) untuk Google Sheets (kolom ke-8 `hidden` yang backward-compatible dengan sheet `Units` 7 kolom) dan upload foto ke Google Drive (`action: 'uploadImage'`).

## Pengaturan Tampilan Website

Menu **Pengaturan Web** menyediakan nama dealer, WhatsApp, teks hero, logo, warna aksen, dan gaya hero (`dark`, `brand`, `light`). Logo bisa ditempel sebagai URL atau diunggah ke Google Drive ketika GAS aktif. Tanpa GAS, nilai tersimpan di localStorage browser. Untuk lintas perangkat, perbarui/deploy `apps-script/Code.gs` versi terbaru; aksi `saveWebSettings` hanya mengubah sheet Settings dan tidak menulis ulang unit/skema kredit. Halaman publik desktop/mobile memakai field yang sama dan menyimpan cache lokal sebagai fallback.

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

## Upload Gambar ke Google Drive & Foto Awal `assets/images/`

- **Folder Google Drive default:** `1KPoBMA8TpYo1kQEdNgRWNPW9_ShwS5KP` (`https://drive.google.com/drive/folders/1KPoBMA8TpYo1kQEdNgRWNPW9_ShwS5KP?hl=id-ID`), dapat diganti melalui Script Property `DRIVE_FOLDER_ID` di Google Apps Script.
- **Aktivasi upload Drive (wajib setelah memperbarui `apps-script/Code.gs`):**
  1. Salin isi terbaru [`apps-script/Code.gs`](apps-script/Code.gs) ke editor Apps Script dan simpan (**Ctrl+S**).
  2. Jalankan salah satu fungsi atau klik **Deploy -> Manage deployments -> Edit (ikon pensil) -> Version: New version -> Deploy**.
  3. Saat diminta oleh Google, klik **Authorize access** untuk memberikan izin **Google Drive** agar `action: 'uploadImage'` dapat menyimpan foto ke folder tujuan dan mengatur akses `Anyone with the link` (Viewer).
- **Perilaku di `admin.html` & `index.html`:**
  - Bila endpoint GAS terhubung, upload foto utama maupun varian warna di `admin.html` akan dikirim ke Google Drive via `POST action: 'uploadImage'` dan hanya URL hasilnya (`https://lh3.googleusercontent.com/d/<fileId>`) yang disimpan — bukan base64 — sehingga kuota `localStorage` dan batas sel Google Sheets (50.000 karakter) tetap aman.
  - Jika URL `lh3.googleusercontent.com/d/<fileId>` gagal dimuat di browser, `index.html` dan `admin.html` otomatis melakukan fallback ke `https://drive.google.com/thumbnail?id=<fileId>&sz=w1200`.
  - Bila GAS belum terhubung, `admin.html` tetap memakai fallback kompresi lokal ke `localStorage` disertai peringatan.
- **Foto awal (`assets/images/` + `image-seed.js`):**
  - Karena folder Google Drive pengguna bersifat privat, foto produk dan varian warna awal dari `https://www.astra-honda.com/product/` disimpan siap pakai di `assets/images/<slug-produk>/<slug-varian>.<ext>` (daftar lengkap ada di [`assets/images/manifest.json`](assets/images/manifest.json)) dan dipetakan melalui [`image-seed.js`](image-seed.js).
  - `index.html` dan `admin.html` melakukan merge otomatis dari `image-seed.js` **hanya** untuk unit/varian yang masih memakai placeholder `placehold.co` (tidak menimpa foto kustom atau hasil sinkronisasi GAS).
  - Jika ingin memindahkan/mengelola foto langsung di Google Drive, Anda dapat mengunggah isi `assets/images/` ke folder `1KPoBMA8TpYo1kQEdNgRWNPW9_ShwS5KP` atau cukup mengunggah foto baru melalui `admin.html` setelah GAS di-deploy ulang.
