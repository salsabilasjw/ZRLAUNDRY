-- ============================================================================
-- MIGRASI 002: TABEL PROFIL OWNER, ADMIN & KASIR (public.staff_profiles)
-- Jalankan di Supabase Dashboard (project ZrLaundry) -> SQL Editor -> Run
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- Hapus versi lama jika sebelumnya sempat dibuat dengan struktur email-only
DROP TABLE IF EXISTS public.staff_profiles CASCADE;

CREATE TABLE public.staff_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  username TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  email TEXT UNIQUE,
  phone TEXT NOT NULL DEFAULT '-',
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'cashier'
    CHECK (role IN ('owner', 'admin', 'cashier')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_staff_profiles_username ON public.staff_profiles (LOWER(username));
CREATE INDEX idx_staff_profiles_role ON public.staff_profiles (role);
CREATE INDEX idx_staff_profiles_active ON public.staff_profiles (is_active);

CREATE TRIGGER trg_staff_profiles_updated_at
  BEFORE UPDATE ON public.staff_profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- Aktifkan RLS agar tabel staff_profiles (terutama password_hash) tidak bisa dibaca lewat Data API publik
REVOKE ALL ON public.staff_profiles FROM anon, authenticated;
ALTER TABLE public.staff_profiles ENABLE ROW LEVEL SECURITY;

-- Seed 3 akun default (password di-hash bcrypt menggunakan pgcrypto):
-- 1. owner / owner1234
-- 2. kasir / kasir1234
-- 3. admin / admin1234
INSERT INTO public.staff_profiles (username, name, phone, password_hash, role, is_active)
VALUES
  ('owner', 'Owner ZR Laundry', '-', crypt('owner1234', gen_salt('bf')), 'owner', TRUE),
  ('kasir', 'Kasir ZR Laundry', '-', crypt('kasir1234', gen_salt('bf')), 'cashier', TRUE),
  ('admin', 'Admin ZR Laundry', '-', crypt('admin1234', gen_salt('bf')), 'admin', TRUE)
ON CONFLICT (username) DO UPDATE
SET
  password_hash = EXCLUDED.password_hash,
  role = EXCLUDED.role,
  is_active = TRUE;
