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

## Pembagian Tugas Backend (2 Orang)

| Aspek | Orang 1: Portal Pelanggan (Publik) | Orang 2: Portal Kasir & Operasional (Internal) |
|---|---|---|
| **Fokus Utama** | Semua kebutuhan user tanpa login: lihat harga, cek member, buat pesanan online, lacak cucian, dan upload bukti bayar. | Semua kebutuhan internal toko: login kasir, kelola daftar pesanan masuk, ubah status cucian, kelola layanan/member, dan rekap omzet. |
| **File Tanggung Jawab** | • `serviceController.js` (read layanan)<br>• `orderController.js` (create order & tracking resi)<br>• `memberController.js` (cek & daftar member)<br>• `uploadMiddleware.js` (upload bukti transfer pelanggan) | • `cashierController.js` (login, profil, rekap pendapatan)<br>• `authMiddleware.js` (proteksi JWT kasir)<br>• `orderController.js` (list semua order, update status cucian & status bayar)<br>• CRUD layanan/member oleh kasir (`serviceController.js` & `memberController.js`) |
| **Keunggulan** | Bisa langsung dites end-to-end dengan halaman depan/pelanggan di React lebih cepat. | Fokus mengamankan seluruh fitur admin agar tidak bisa diakses sembarang orang tanpa token. |

---

## Daftar Endpoint API

### Orang 1 — Portal Pelanggan (Publik)
- `GET /api/services` — Read layanan aktif
- `POST /api/orders` — Buat pesanan online + upload bukti transfer (`paymentProof` max 2MB)
- `POST /api/orders/quick` — Buat pesanan kilat
- `GET /api/orders/track/:receiptCode` — Lacak cucian berdasarkan resi
- `POST /api/members` — Daftar member baru (+ upload bukti transfer)
- `GET /api/members/check?phone=08xxx` — Cek status member aktif

### Orang 2 — Portal Kasir & Operasional (Internal)
- `POST /api/cashier/login` — Login kasir (Supabase Auth, mengembalikan `accessToken`)
- *(Semua endpoint di bawah wajib header `Authorization: Bearer <accessToken>`)*
- `GET /api/cashier/profile` — Profil kasir yang sedang login
- `GET /api/cashier/summary?date=YYYY-MM-DD` — Rekap pendapatan (Cash vs Transfer)
- `GET /api/cashier/orders` — List semua order
- `POST /api/cashier/orders/walkin` — Input pesanan walk-in kasir
- `PATCH /api/cashier/orders/:receiptCode` — Update status cucian & status/metode bayar
- `GET /api/cashier/orders/:receiptCode/proof` — Signed URL bukti transfer
- `POST /api/cashier/services`, `PATCH /api/cashier/services/:id`, `DELETE /api/cashier/services/:id` — CRUD layanan
- `GET /api/cashier/members`, `PATCH /api/cashier/members/:id`, `DELETE /api/cashier/members/:id` — CRUD/verifikasi member
