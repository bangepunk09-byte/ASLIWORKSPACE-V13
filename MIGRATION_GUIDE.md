# Panduan Arsitektur & Migrasi Produksi — aslispace (ASLI Workspace)

Dokumen ini disusun sebagai panduan lengkap untuk tim IT / DevOps saat memigrasikan aplikasi **aslispace (ASLI Workspace)** ke server produksi (VPS Linux dengan PM2, Docker Compose, atau Cloud VM).

---

## 1. Gambaran Umum Arsitektur

- **Model Aplikasi**: Full-Stack Monolith (Frontend React 19 SPA + Backend Express 4 REST API + WebSocket `ws` + Background Schedulers berjalan pada **1 proses Node.js di port `3000`**).
- **Multi-Tenant**: Mendukung banyak ruang kerja (*room*) melalui URL `/w/:slug/*` dan header `x-room-slug`, diisolasi per request dengan Node.js `AsyncLocalStorage`.
- **Database Utama**: PostgreSQL 15/16 via Drizzle ORM (`src/db/schema.ts` — 9 tabel inti: `users`, `tasks`, `conversations`, `messages`, `posts`, `circle_notes`, `workspace_state`, `uploaded_files`, `workspace_snapshots`).
- **Pola Persistensi Hybrid**:
  - State workspace aktif disimpan di RAM untuk performa real-time, lalu disinkronkan secara otomatis ke **PostgreSQL** dan cache disk lokal (`uploads/`, `.circle_db.json`, `.circle_platform_state.json`).
  - **ATURAN WAJIB DEPLOYMENT**: Jalankan aplikasi dalam **Single Instance (`instances: 1`, `exec_mode: "fork"`)** seperti pada `ecosystem.config.cjs` atau 1 container `app` pada `docker-compose.yml`. Jangan jalankan PM2 *cluster mode* atau multi-replica tanpa menambahkan Redis Pub/Sub dan pemisahan worker scheduler terlebih dahulu.

---

## 2. Spesifikasi Minimum Server

| Komponen | Minimum | Rekomendasi Produksi |
| --- | --- | --- |
| **CPU** | 2 vCPU | 4 vCPU |
| **RAM** | 2 GB | 4–8 GB (`NODE_OPTIONS=--max-old-space-size=1024` atau `2048`) |
| **Disk** | 20 GB SSD | 50+ GB SSD (untuk DB + lampiran dokumen & backup) |
| **OS** | Ubuntu 22.04 / 24.04 LTS | Ubuntu 24.04 LTS |
| **Runtime** | Node.js 20 LTS / 22 LTS | Node.js 22 LTS + PostgreSQL 16 + Nginx |

---

## 3. Data & Rahasia Kritis yang Wajib Dipindahkan

> **PENTING:** Jangan sampai melewatkan poin #1 di bawah ini sebelum menyalakan server baru.

1. **Master Key Enkripsi (`APP_ENCRYPTION_SECRET` atau file `.circle_key`)**
   - Pesan chat dan URL kalender rahasia dienkripsi *at-rest* dengan **AES-256-GCM**, serta token sesi ditandatangani dengan **HMAC-SHA256** memakai kunci ini.
   - Jika nilai `APP_ENCRYPTION_SECRET` (atau isi `.circle_key`) berbeda di server baru, **pesan chat lama tidak akan bisa didekripsi** dan semua sesi login aktif akan otomatis logout.
   - Pastikan izin file `.circle_key` (jika digunakan) adalah `chmod 600 .circle_key`.
2. **Database PostgreSQL**
   - Lakukan `pg_dump` dari database lama dan `pg_restore` ke PostgreSQL baru, **atau** unduh full backup JSON dari menu **Settings → Backup & Restore** di aplikasi lalu restore di server baru.
3. **File Disk Persisten**
   - Salin folder `uploads/` (lampiran file, logo, avatar).
   - Salin `.circle_platform_state.json` (daftar tenant/room, konfigurasi paket SaaS, branding platform).
   - Salin `.circle_db.json` (jika sebelumnya berjalan tanpa PostgreSQL atau sebagai fallback lokal).
   - Salin folder backup otomatis (jika ada) dan `firebase-applet-config.json`.

---

## 4. Konfigurasi Environment Variables (`.env`)

Salin `.env.example` menjadi `.env` di server produksi lalu isi seluruh nilai yang relevan:

```bash
cp .env.example .env
chmod 600 .env
```

Daftar variabel inti:
- **Server & Domain**: `NODE_ENV=production`, `PORT=3000`, `APP_URL=https://workspace.domainanda.com`, `ALLOWED_ORIGINS=https://workspace.domainanda.com`
- **Keamanan**: `APP_ENCRYPTION_SECRET` (minimal 32 karakter acak atau samakan dengan kunci lama), `SESSION_SECRET`
- **PostgreSQL Runtime**: `SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME`
- **PostgreSQL Migrasi Skema (Drizzle)**: `SQL_ADMIN_USER`, `SQL_ADMIN_PASSWORD` (dipakai oleh `src/db/drizzle.config.ts`)
- **Integrasi Opsional**: `GEMINI_API_KEY`, `SMTP_*` / `RESEND_API_KEY`, `PAYMENT_GATEWAY_PROVIDER` (`midtrans` / `xendit` / `doku`) beserta kredensialnya, dan `VITE_OWNER_CONSOLE_PATH` (default `/asli-console`, di-bake saat build frontend).
- **Demo Mode**: Pastikan `ENABLE_DEMO_AUTH` **tidak diaktifkan** di produksi.

> **Catatan SSL PostgreSQL Cloud (RDS / Supabase / Neon):**
> File `src/db/index.ts` dan `src/db/drizzle.config.ts` saat ini disetel untuk koneksi lokal/VPC (`ssl: false`). Jika PostgreSQL produksi mewajibkan TLS/SSL publik, aktifkan opsi `ssl: { rejectUnauthorized: true }` (atau sesuai sertifikat CA provider Anda) di kedua file tersebut sebelum build.

---

## 5. Opsi Deployment A — VPS Linux + PM2 + Nginx (Direkomendasikan untuk VPS Standar)

### Langkah 1: Install Dependensi & Push Skema Database
```bash
# 1. Install package
npm ci

# 2. Sinkronkan 9 tabel PostgreSQL (butuh SQL_HOST, SQL_DB_NAME, SQL_ADMIN_USER, SQL_ADMIN_PASSWORD di .env)
npx drizzle-kit push --config=src/db/drizzle.config.ts

# 3. Build frontend produksi ke folder /dist
npm run build
```

### Langkah 2: Jalankan dengan PM2 (Single Instance)
```bash
pm2 start ecosystem.config.cjs
pm2 save
pm2 startup
```
Pantau log startup:
```bash
pm2 logs asli-workspace --lines 100
```

### Langkah 3: Pasang Reverse Proxy Nginx + SSL
1. Salin `deploy/nginx.conf.example` ke `/etc/nginx/sites-available/aslispace`.
2. Ganti `workspace.domainanda.com` dengan domain asli Anda.
3. Aktifkan konfigurasi dan pasang SSL Let's Encrypt (Certbot):
```bash
sudo ln -s /etc/nginx/sites-available/aslispace /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d workspace.domainanda.com
```

---

## 6. Opsi Deployment B — Docker & Docker Compose

Repository ini sudah dilengkapi `Dockerfile`, `.dockerignore`, dan `docker-compose.yml` (bundling `app` + `postgres:16-alpine`).

```bash
# 1. Siapkan file .env (pastikan SQL_HOST=postgres jika memakai container postgres bawaan compose)
cp .env.example .env

# 2. Build & jalankan stack
docker compose up -d --build

# 3. Sinkronkan skema tabel PostgreSQL pertama kali
docker compose exec app npx drizzle-kit push --config=src/db/drizzle.config.ts

# 4. Cek kesehatan container & log
docker compose ps
docker compose logs -f app
```

> Untuk produksi dengan HTTPS, pasang Nginx (menggunakan `deploy/nginx.conf.example`) atau Caddy/Traefik di depan port `127.0.0.1:3000`.

---

## 7. Konfigurasi Pihak Ketiga Setelah Ganti Domain

1. **Firebase Console**
   - Masuk ke **Authentication → Settings → Authorized Domains**, lalu tambahkan domain produksi baru Anda.
   - Jika server berjalan di luar Google Cloud dan menggunakan Firebase Admin / Firestore Backup, pasang kredensial Service Account (`GOOGLE_APPLICATION_CREDENTIALS=/path/to/service-account.json`).
2. **Google Cloud Console (Jika menggunakan Google Calendar / Drive / Gmail)**
   - Tambahkan `https://workspace.domainanda.com` ke **Authorized JavaScript Origins** dan **Authorized Redirect URIs** pada OAuth Client Anda.
3. **Payment Gateway (Midtrans / Xendit / DOKU)**
   - Perbarui URL Notification / Webhook ke domain baru (`https://workspace.domainanda.com/api/...`).

---

## 8. Checklist Verifikasi Pasca-Migrasi

- [ ] **Health Check**: `curl -i https://workspace.domainanda.com/api/workspace/persistence-status` mengembalikan HTTP `200` JSON.
- [ ] **Autentikasi**: Login Google dan Login Email/Password berjalan normal; refresh halaman tidak mengeluarkan sesi (cookie `Secure` + `HttpOnly` tersimpan).
- [ ] **WebSocket Real-Time**: Buka 2 browser berbeda, kirim pesan chat → pesan langsung muncul tanpa refresh.
- [ ] **Dekripsi Pesan Lama**: Riwayat chat lama terbaca utuh (tidak muncul `[Pesan terenkripsi tidak dapat diverifikasi]`).
- [ ] **Upload & Pratinjau Dokumen**: Upload PDF/DOCX/XLSX di Sales Pipeline atau Tasks berhasil (uji file > 5 MB untuk memastikan `client_max_body_size 50M` di Nginx aktif).
- [ ] **Modul Utama**: Dashboard, Tasks, Sales Pipeline & Daily Task, Marketing Hub, HR Hub, Schedule, dan Settings (indikator koneksi PostgreSQL sehat).
- [ ] **Backup Otomatis**: Uji unduh snapshot backup dari menu Settings sebagai Super Admin.

---

## 9. Backup Rutin & Rollback Plan

- **Backup Harian PostgreSQL** (tambahkan di `crontab` server):
  ```bash
  0 2 * * * pg_dump -h 127.0.0.1 -U "$SQL_USER" "$SQL_DB_NAME" | gzip > /var/backups/aslispace/db_$(date +\%F).sql.gz
  ```
- **Backup Folder Upload**: Sinkronkan `/path/to/app/uploads` ke object storage (S3/GCS/R2) atau server backup secara berkala dengan `rclone`/`rsync`.
- **Rollback**: Simpan image Docker / tag Git versi sebelumnya beserta dump database sebelum rilis besar agar pemulihan dapat dilakukan dalam hitungan menit.
