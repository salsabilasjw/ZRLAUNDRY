-- ============================================================================
-- ZR LAUNDRY - SUPABASE BACKEND SCHEMA, SEED, RLS, RPC & STORAGE
-- Project: https://lwjhqiokogsxfeuilitw.supabase.co
-- Catatan: Migrasi `init_zrlaundry_schema` sudah diterapkan ke project ZrLaundry.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS public.services (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL,
  unit TEXT NOT NULL,
  price INTEGER NOT NULL CHECK (price >= 0),
  icon TEXT NOT NULL DEFAULT '🧺',
  color TEXT NOT NULL DEFAULT 'sky',
  is_member_included BOOLEAN NOT NULL DEFAULT FALSE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  member_code TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  password_hash TEXT,
  price_nominal INTEGER NOT NULL DEFAULT 150000,
  payment_method TEXT NOT NULL DEFAULT 'Cash (Tunai)',
  payment_status TEXT NOT NULL DEFAULT 'Belum Lunas'
    CHECK (payment_status IN ('Lunas', 'Belum Lunas')),
  payment_proof_url TEXT,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'active', 'expired')),
  quota_kg NUMERIC(10, 2) NOT NULL DEFAULT 60 CHECK (quota_kg > 0),
  used_kg NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (used_kg >= 0),
  started_at DATE NOT NULL DEFAULT CURRENT_DATE,
  expires_at DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  receipt_code TEXT UNIQUE NOT NULL,
  source TEXT NOT NULL DEFAULT 'online'
    CHECK (source IN ('online', 'quick', 'offline')),
  customer_name TEXT NOT NULL,
  customer_phone TEXT NOT NULL DEFAULT '-',
  service_name TEXT NOT NULL,
  qty NUMERIC(10, 2) NOT NULL DEFAULT 1 CHECK (qty > 0),
  unit_price INTEGER NOT NULL DEFAULT 0 CHECK (unit_price >= 0),
  total_nominal INTEGER NOT NULL DEFAULT 0 CHECK (total_nominal >= 0),
  is_member_free BOOLEAN NOT NULL DEFAULT FALSE,
  member_id UUID REFERENCES public.members(id) ON DELETE SET NULL,
  member_used_kg NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (member_used_kg >= 0),
  status TEXT NOT NULL DEFAULT 'Pending'
    CHECK (status IN ('Menjemput', 'Pending', 'Sedang Proses', 'Selesai', 'Diantar', 'Dibatalkan')),
  payment_status TEXT NOT NULL DEFAULT 'Belum Lunas'
    CHECK (payment_status IN ('Lunas', 'Belum Lunas')),
  payment_method TEXT NOT NULL DEFAULT 'Cash (Tunai)'
    CHECK (payment_method IN ('Cash (Tunai)', 'Transfer Bank')),
  payment_proof_url TEXT,
  order_date DATE NOT NULL DEFAULT CURRENT_DATE,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_orders_receipt_code ON public.orders (receipt_code);
CREATE INDEX IF NOT EXISTS idx_orders_order_date ON public.orders (order_date DESC);
CREATE INDEX IF NOT EXISTS idx_orders_status ON public.orders (status);
CREATE INDEX IF NOT EXISTS idx_members_phone ON public.members (phone);
CREATE INDEX IF NOT EXISTS idx_members_code ON public.members (member_code);

CREATE TABLE IF NOT EXISTS public.feedbacks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_name TEXT NOT NULL DEFAULT 'Anonim',
  rating INTEGER NOT NULL DEFAULT 5 CHECK (rating BETWEEN 1 AND 5),
  message TEXT NOT NULL,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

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

DROP TRIGGER IF EXISTS trg_orders_updated_at ON public.orders;
CREATE TRIGGER trg_orders_updated_at
  BEFORE UPDATE ON public.orders
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

INSERT INTO public.services (id, title, description, category, unit, price, icon, color, is_member_included, sort_order)
VALUES
  ('kiloan-2hari', 'Cuci Kiloan Reguler (2 Hari)', 'Pengerjaan 2 hari, bersih, wangi, dan rapi.', 'Reguler', '/ kg', 8000, '👕', 'sky', TRUE, 1),
  ('kiloan-express-1hari', 'Cuci Express (1 Hari)', 'Layanan kilat selesai dalam 1 hari.', 'Express', '/ kg', 10000, '⚡', 'pink', TRUE, 2),
  ('kiloan-express-sameday', 'Cuci Express (Pagi/Sore)', 'Selesai di hari yang sama (Pagi ambil Sore).', 'Express', '/ kg', 15000, '🚀', 'pink', TRUE, 3),
  ('sprei', 'Cuci Sprei', 'Pembersihan mendalam untuk sprei tempat tidur.', 'Satuan / Kiloan', '/ kg', 9000, '🛏️', 'sky', TRUE, 4),
  ('bedcover', 'Cuci Bed Cover', 'Bersih mendalam untuk selimut tebal & bedcover.', 'Satuan / Kiloan', '/ kg', 10000, '🛌', 'pink', TRUE, 5),
  ('baju-gaun', 'Cuci Baju Gaun', 'Perawatan ekstra halus untuk gaun & gaun pesta.', 'Satuan', '/ pcs', 30000, '👗', 'pink', FALSE, 6),
  ('jas-baju', 'Cuci Jas / Baju', 'Perawatan khusus bahan tebal dan jas atasan.', 'Satuan', '/ pcs', 15000, '🧥', 'sky', FALSE, 7),
  ('jas-setelan', 'Cuci Jas Setelan', 'Pembersihan lengkap untuk atasan dan bawahan jas.', 'Satuan', '/ pcs', 30000, '👔', 'sky', FALSE, 8),
  ('sepatu', 'Cuci Sepatu', 'Deep cleaning bagian sol dan upper sepatu.', 'Satuan', '/ pasang', 25000, '👟', 'sky', FALSE, 9),
  ('tas', 'Cuci Tas', 'Pembersihan bahan tas ransel/kasual.', 'Satuan / Kiloan', '/ kg', 15000, '🎒', 'pink', TRUE, 10),
  ('gorden', 'Cuci Gorden', 'Pembersihan mendalam dari debu dan kuman.', 'Satuan / Kiloan', '/ kg', 10000, '🪟', 'sky', TRUE, 11),
  ('boneka-kecil', 'Cuci Boneka Kecil', 'Pembersihan higienis untuk boneka ukuran kecil.', 'Satuan', '/ pcs', 20000, '🧸', 'pink', FALSE, 12),
  ('boneka-sedang', 'Cuci Boneka Sedang', 'Pembersihan higienis untuk boneka ukuran sedang.', 'Satuan', '/ pcs', 30000, '🧸', 'pink', FALSE, 13),
  ('boneka-besar', 'Cuci Boneka Besar', 'Pembersihan higienis untuk boneka ukuran besar.', 'Satuan', '/ pcs', 40000, '🧸', 'pink', FALSE, 14)
ON CONFLICT (id) DO NOTHING;

GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT ON public.services TO anon, authenticated;
GRANT INSERT ON public.orders, public.members TO anon, authenticated;
GRANT ALL ON public.services, public.orders, public.members TO authenticated;

ALTER TABLE public.services ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Public can read active services"
  ON public.services FOR SELECT
  TO anon, authenticated
  USING (is_active = TRUE);

CREATE POLICY "Authenticated cashier can manage services"
  ON public.services FOR ALL
  TO authenticated
  USING ((select auth.uid()) IS NOT NULL)
  WITH CHECK ((select auth.uid()) IS NOT NULL);

CREATE POLICY "Public can create online or quick orders"
  ON public.orders FOR INSERT
  TO anon, authenticated
  WITH CHECK (
    source IN ('online', 'quick')
    AND length(trim(customer_name)) > 0
    AND qty > 0
  );

CREATE POLICY "Authenticated cashier has full access to orders"
  ON public.orders FOR ALL
  TO authenticated
  USING ((select auth.uid()) IS NOT NULL)
  WITH CHECK ((select auth.uid()) IS NOT NULL);

CREATE POLICY "Public can register member"
  ON public.members FOR INSERT
  TO anon, authenticated
  WITH CHECK (
    length(trim(name)) > 0
    AND length(trim(phone)) > 0
    AND status = 'pending'
    AND payment_status = 'Belum Lunas'
  );

CREATE POLICY "Authenticated cashier has full access to members"
  ON public.members FOR ALL
  TO authenticated
  USING ((select auth.uid()) IS NOT NULL)
  WITH CHECK ((select auth.uid()) IS NOT NULL);

CREATE OR REPLACE FUNCTION public.track_order_by_receipt(p_receipt_code TEXT)
RETURNS TABLE (
  receipt_code TEXT,
  service_name TEXT,
  qty NUMERIC,
  status TEXT,
  payment_status TEXT,
  order_date DATE,
  created_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    o.receipt_code,
    o.service_name,
    o.qty,
    o.status,
    o.payment_status,
    o.order_date,
    o.created_at,
    o.updated_at
  FROM public.orders o
  WHERE UPPER(TRIM(o.receipt_code)) = UPPER(TRIM(p_receipt_code))
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.track_order_by_receipt(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.track_order_by_receipt(TEXT) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.check_active_member(p_phone TEXT)
RETURNS TABLE (
  member_code TEXT,
  name TEXT,
  status TEXT,
  quota_kg NUMERIC,
  used_kg NUMERIC,
  remaining_kg NUMERIC
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    m.member_code,
    m.name,
    m.status,
    m.quota_kg,
    m.used_kg,
    GREATEST(0, m.quota_kg - m.used_kg) AS remaining_kg
  FROM public.members m
  WHERE regexp_replace(regexp_replace(m.phone, '[^0-9]', '', 'g'), '^62', '0') =
        regexp_replace(regexp_replace(p_phone, '[^0-9]', '', 'g'), '^62', '0')
    AND m.status = 'active'
    AND m.used_kg < m.quota_kg
  ORDER BY m.created_at DESC
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.check_active_member(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.check_active_member(TEXT) TO anon, authenticated;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'payment-proofs',
  'payment-proofs',
  FALSE,
  2097152,
  ARRAY['image/jpeg', 'image/png', 'application/pdf']
)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "Public can upload payment proofs"
  ON storage.objects FOR INSERT
  TO anon, authenticated
  WITH CHECK (bucket_id = 'payment-proofs');

DROP POLICY IF EXISTS "Authenticated cashier can view payment proofs" ON storage.objects;
CREATE POLICY "Authenticated cashier can view payment proofs"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (bucket_id = 'payment-proofs');

-- 11. TABEL PROFIL OWNER, ADMIN & KASIR (staff_profiles)
CREATE TABLE IF NOT EXISTS public.staff_profiles (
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

CREATE INDEX IF NOT EXISTS idx_staff_profiles_username ON public.staff_profiles (LOWER(username));
CREATE INDEX IF NOT EXISTS idx_staff_profiles_role ON public.staff_profiles (role);
CREATE INDEX IF NOT EXISTS idx_staff_profiles_active ON public.staff_profiles (is_active);

DROP TRIGGER IF EXISTS trg_staff_profiles_updated_at ON public.staff_profiles;
CREATE TRIGGER trg_staff_profiles_updated_at
  BEFORE UPDATE ON public.staff_profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

REVOKE ALL ON public.staff_profiles FROM anon, authenticated;
ALTER TABLE public.staff_profiles ENABLE ROW LEVEL SECURITY;

INSERT INTO public.staff_profiles (username, name, phone, password_hash, role, is_active)
VALUES
  ('owner', 'Owner ZR Laundry', '-', crypt('owner1234', gen_salt('bf')), 'owner', TRUE),
  ('kasir', 'Kasir ZR Laundry', '-', crypt('kasir1234', gen_salt('bf')), 'cashier', TRUE),
  ('admin', 'Admin ZR Laundry', '-', crypt('admin123', gen_salt('bf')), 'admin', TRUE)
ON CONFLICT (username) DO NOTHING;
