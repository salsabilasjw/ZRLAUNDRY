# ZR Laundry

Web aplikasi pemesanan dan manajemen operasional untuk ZR Laundry. Terdiri dari halaman pelanggan (pemesanan online, cek resi, dan chat bantuan), halaman khusus member kuota 60 kg, serta dashboard internal untuk kasir, admin, dan owner.

## Demo Live

Aplikasi sudah di-deploy di Vercel dan terhubung ke database Supabase:

- **Halaman Pelanggan:** https://zrlaundry.vercel.app
- **Area Member (Login / Daftar):** https://zrlaundry.vercel.app/member
- **Dashboard Kasir / Owner:** https://zrlaundry.vercel.app/kasir

### Akun Demo Dashboard (`/kasir`)

| Role | Username | Password | Akses |
| --- | --- | --- | --- |
| Owner | `owner` | `owner1234` | Semua fitur, rekap omzet, kelola layanan, kelola akun staff |
| Admin | `admin` | `admin1234` | Antrian, kasir walk-in, member, kelola layanan, rekap omzet |
| Kasir | `kasir` | `kasir1234` | Antrian pesanan, timbang ulang, kasir walk-in, verifikasi member |

Untuk mencoba alur member, bisa langsung daftar akun baru di halaman `/member` (pilih metode Cash atau Transfer Bank), lalu aktifkan pembayarannya dari menu **Verifikasi Member** di `/kasir`.

## Fitur

**Pelanggan**
- Daftar layanan & estimasi harga otomatis sesuai berat/jumlah.
- Pemesanan laundry online (antar sendiri atau jemput-antar kurir).
- Jaminan layanan & form kritik/saran (bisa anonim) yang langsung masuk ke Owner.
- Pelacakan status cucian lewat nomor resi (`ZRL-xxxx`) + upload bukti transfer susulan.
- Chat bantuan otomatis untuk cek tarif, lacak resi, dan cek status member.

**Member (Kuota 60 Kg)**
- Halaman login & pendaftaran terpisah dengan kata sandi.
- Paket member Rp 150.000 dengan kuota 60 kg (gratis cuci kiloan reguler + diskon 20% layanan lain selama kuota masih ada).
- Pantau sisa kuota dan riwayat cucian langsung dari akun member.
- Fitur berlangganan ulang dari dalam akun saat kuota 60 kg sudah habis.

**Dashboard Internal (`/kasir`)**
- Antrian pesanan real-time (update status cucian, status bayar, timbang ulang berat, cetak struk, dan notifikasi WA).
- Kasir langsung (POS walk-in) dengan deteksi kuota member otomatis.
- Verifikasi pembayaran & aktivasi member.
- Rekap omzet harian/mingguan/bulanan (Cash & Transfer) dan export CSV.
- Kelola layanan & manajemen akun staff (khusus owner).

## Tech Stack

- **Frontend:** React, Vite, Tailwind CSS
- **Backend:** Node.js, Express.js
- **Database & Storage:** PostgreSQL (Supabase) & Supabase Storage
- **Hosting:** Vercel

## Menjalankan di Lokal

1. Clone repository ini:
   ```bash
   git clone https://github.com/salsabilasjw/ZRLAUNDRY.git
   cd ZRLAUNDRY
   ```

2. Setup backend:
   ```bash
   cd backend
   npm install
   cp .env.example .env
   ```
   Isi kredensial database dan Supabase di `backend/.env`, lalu jalankan:
   ```bash
   npm run dev
   ```

3. Setup frontend (buka terminal baru):
   ```bash
   cd frontend
   npm install
   npm run dev
   ```

Frontend berjalan di `http://localhost:5173` dan backend di `http://localhost:5000`.
