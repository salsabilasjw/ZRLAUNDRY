# ZR Laundry - Backend API (Express + Direct PostgreSQL + Supabase)

Backend REST API untuk ZR Laundry menggunakan:
- **Direct PostgreSQL (`pg`)** lewat `DATABASE_URL` untuk query tabel `services`, `orders`, dan `members`.
- **Supabase SDK (`@supabase/supabase-js`)** untuk Auth Kasir (JWT) dan Storage (`payment-proofs`).

## Cara Menjalankan di Lokal (VS Code)

1. Buka file `backend/.env` lalu ganti `[YOUR-DATABASE-PASSWORD]` dengan password database Supabase Anda:
   ```env
   DATABASE_URL=postgresql://postgres.lwjhqiokogsxfeuilitw:PASSWORD_ASLI_ANDA@aws-0-ap-northeast-1.pooler.supabase.com:6543/postgres
   ```
2. Jalankan server:
   ```powershell
   cd backend
   npm.cmd install
   npm.cmd run dev
   ```
   *(Gunakan `npm.cmd` jika PowerShell memblokir script `npm.ps1`.)*

Server berjalan di `http://localhost:5000`. Cek status koneksi database di `http://localhost:5000/api/health`.

---

## Daftar Endpoint API

### Portal Pelanggan (Publik)
- `GET /api/services` — Read layanan aktif
- `POST /api/orders` — Buat pesanan online + upload bukti transfer (`paymentProof` max 2MB)
- `POST /api/orders/quick` — Buat pesanan kilat
- `GET /api/orders/track/:receiptCode` — Lacak cucian berdasarkan resi
- `POST /api/members` — Daftar member baru (+ upload bukti transfer)
- `GET /api/members/check?phone=08xxx` — Cek status member aktif
- `POST /api/chat` — Asisten otomatis & Gemini AI chatbox

### Portal Kasir & Operasional (Internal)
- `POST /api/cashier/login` — Login staff (username/password `staff_profiles` atau Supabase Auth, mengembalikan `accessToken`)
- *(Semua endpoint di bawah wajib header `Authorization: Bearer <accessToken>`)*
- `GET /api/cashier/profile` — Profil owner/admin/kasir yang sedang login
- `GET /api/cashier/summary?period=harian|mingguan|bulanan&date=YYYY-MM-DD` — Rekap pendapatan & statistik pelanggan (khusus Owner & Admin)
- `GET /api/cashier/staff`, `POST /api/cashier/staff`, `PATCH /api/cashier/staff/:id` — Kelola akun staff (khusus Owner)
- `GET /api/cashier/orders` — List semua order (filter, pencarian & pagination)
- `POST /api/cashier/orders/walkin` — Input pesanan walk-in kasir
- `PATCH /api/cashier/orders/:receiptCode` — Update status cucian, timbangan berat, & status/metode bayar
- `GET /api/cashier/orders/:receiptCode/proof` — Signed URL bukti transfer
- `POST /api/cashier/services`, `PATCH /api/cashier/services/:id`, `DELETE /api/cashier/services/:id` — CRUD layanan (khusus Owner & Admin)
- `GET /api/cashier/members`, `PATCH /api/cashier/members/:id`, `DELETE /api/cashier/members/:id` — CRUD/verifikasi member
