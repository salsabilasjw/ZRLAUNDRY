import { isDbConfigured, query } from '../config/db.js';
import { supabase } from '../config/supabase.js';
import { signStaffToken } from '../utils/staffToken.js';

const ALLOWED_STAFF_ROLES = ['owner', 'admin', 'cashier'];

/**
 * POST /api/cashier/login
 * Login menggunakan username (owner / kasir / admin) atau email + password.
 */
export async function loginCashier(req, res, next) {
  try {
    const { username, email, password } = req.body;
    const identifier = String(username || email || '').trim();

    if (!identifier || !password) {
      return res.status(400).json({
        success: false,
        message: 'Username dan password wajib diisi.',
      });
    }

    if (!isDbConfigured && !identifier.includes('@')) {
      return res.status(503).json({
        success: false,
        message:
          'Database belum dikonfigurasi. Ganti [YOUR-DATABASE-PASSWORD] pada DATABASE_URL di backend/.env untuk login dengan username.',
      });
    }

    // 1. Cek ke tabel `public.staff_profiles` menggunakan pgcrypto bcrypt
    if (isDbConfigured) {
      const { rows } = await query(
        `SELECT id, username, name, email, phone, role, is_active,
                (password_hash = crypt($2, password_hash)) AS password_match
         FROM public.staff_profiles
         WHERE LOWER(username) = LOWER($1)
            OR (email IS NOT NULL AND LOWER(email) = LOWER($1))
         LIMIT 1`,
        [identifier, password]
      );

      if (rows.length > 0) {
        const staff = rows[0];

        if (!staff.password_match) {
          return res.status(401).json({
            success: false,
            message: 'Username atau password salah.',
          });
        }

        if (!staff.is_active) {
          return res.status(403).json({
            success: false,
            message: 'Akun Anda sedang dinonaktifkan oleh Owner.',
          });
        }

        const accessToken = signStaffToken({
          id: staff.id,
          username: staff.username,
          role: staff.role,
        });

        return res.json({
          success: true,
          data: {
            accessToken,
            user: {
              id: staff.id,
              username: staff.username,
              name: staff.name,
              email: staff.email,
              role: staff.role,
            },
            staff: {
              id: staff.id,
              username: staff.username,
              name: staff.name,
              email: staff.email,
              phone: staff.phone,
              role: staff.role,
              is_active: staff.is_active,
            },
          },
        });
      }
    }

    // 2. Fallback ke Supabase Auth jika yang dimasukkan berupa email akun Supabase Auth
    if (identifier.includes('@')) {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: identifier,
        password,
      });

      if (!error && data?.session) {
        const metaRole = data.user.app_metadata?.role;
        if (!ALLOWED_STAFF_ROLES.includes(metaRole)) {
          return res.status(403).json({
            success: false,
            message: 'Akun belum terdaftar sebagai Owner, Admin, atau Kasir.',
          });
        }

        return res.json({
          success: true,
          data: {
            accessToken: data.session.access_token,
            refreshToken: data.session.refresh_token,
            expiresAt: data.session.expires_at,
            user: {
              id: data.user.id,
              email: data.user.email,
              role: metaRole,
            },
            staff: {
              id: data.user.id,
              username: data.user.email?.split('@')[0] || 'staff',
              name: data.user.email?.split('@')[0] || 'Staff',
              email: data.user.email,
              phone: '-',
              role: metaRole,
              is_active: true,
            },
          },
        });
      }
    }

    return res.status(401).json({
      success: false,
      message: 'Username atau password salah.',
    });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/cashier/profile
 * Mengambil profil owner/admin/kasir yang sedang login.
 */
export async function getCashierProfile(req, res) {
  return res.json({
    success: true,
    data: {
      id: req.staff?.id || req.user.id,
      username: req.staff?.username || req.user.username || '-',
      name: req.staff?.name || req.user.username || 'Staff',
      email: req.staff?.email || req.user.email || '-',
      phone: req.staff?.phone || '-',
      role: req.staff?.role || 'cashier',
      isActive: req.staff?.is_active ?? true,
    },
  });
}

/**
 * GET /api/cashier/staff (Khusus Owner / Admin)
 * Melihat semua daftar owner, admin, dan kasir di `public.staff_profiles`.
 */
export async function getStaffList(_req, res, next) {
  try {
    const { rows } = await query(
      `SELECT id, username, name, email, phone, role, is_active, created_at, updated_at
       FROM public.staff_profiles
       ORDER BY
         CASE role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 ELSE 2 END,
         created_at DESC`
    );

    return res.json({
      success: true,
      data: rows,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/cashier/staff (Khusus Owner / Admin)
 * Membuat akun baru di `public.staff_profiles` menggunakan username & password.
 */
export async function createStaffAccount(req, res, next) {
  try {
    const {
      username,
      name,
      password,
      email = null,
      phone = '-',
      role = 'cashier',
    } = req.body;

    if (!username?.trim() || !name?.trim() || !password || password.length < 6) {
      return res.status(400).json({
        success: false,
        message: 'Username, nama, dan password (minimal 6 karakter) wajib diisi.',
      });
    }

    if (!ALLOWED_STAFF_ROLES.includes(role)) {
      return res.status(400).json({
        success: false,
        message: 'Role harus owner, admin, atau cashier.',
      });
    }

    const cleanUsername = username.trim().toLowerCase().replace(/\s+/g, '');
    const { rows } = await query(
      `INSERT INTO public.staff_profiles
        (username, name, email, phone, password_hash, role, is_active)
       VALUES ($1, $2, $3, $4, crypt($5, gen_salt('bf')), $6, TRUE)
       RETURNING id, username, name, email, phone, role, is_active, created_at`,
      [
        cleanUsername,
        name.trim(),
        email?.trim() || null,
        phone?.trim() || '-',
        password,
        role,
      ]
    );

    return res.status(201).json({
      success: true,
      message: 'Akun staff berhasil dibuat.',
      data: rows[0],
    });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({
        success: false,
        message: 'Username atau email sudah digunakan.',
      });
    }
    next(err);
  }
}

/**
 * PATCH /api/cashier/staff/:id (Khusus Owner / Admin)
 * Mengubah role, status aktif/nonaktif, atau reset password akun staff.
 */
export async function updateStaffProfile(req, res, next) {
  try {
    const { id } = req.params;
    const { name, phone, role, isActive, password } = req.body;

    if (id === req.user.id && isActive === false) {
      return res.status(400).json({
        success: false,
        message: 'Anda tidak bisa menonaktifkan akun Anda sendiri.',
      });
    }

    if (id === req.user.id && role !== undefined && role !== 'owner') {
      return res.status(400).json({
        success: false,
        message: 'Anda tidak bisa menurunkan role akun Owner Anda sendiri.',
      });
    }

    if (role !== undefined && !ALLOWED_STAFF_ROLES.includes(role)) {
      return res.status(400).json({
        success: false,
        message: 'Role harus owner, admin, atau cashier.',
      });
    }

    if (password !== undefined && password !== '' && String(password).length < 6) {
      return res.status(400).json({
        success: false,
        message: 'Password baru minimal 6 karakter.',
      });
    }

    const setClauses = [];
    const values = [];

    if (name !== undefined) {
      values.push(name.trim());
      setClauses.push(`name = $${values.length}`);
    }
    if (phone !== undefined) {
      values.push(phone.trim() || '-');
      setClauses.push(`phone = $${values.length}`);
    }
    if (role !== undefined) {
      values.push(role);
      setClauses.push(`role = $${values.length}`);
    }
    if (typeof isActive === 'boolean') {
      values.push(isActive);
      setClauses.push(`is_active = $${values.length}`);
    }
    if (password && String(password).length >= 6) {
      values.push(String(password));
      setClauses.push(`password_hash = crypt($${values.length}, gen_salt('bf'))`);
    }

    if (setClauses.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Tidak ada data staff yang diperbarui.',
      });
    }

    values.push(id);
    const { rows } = await query(
      `UPDATE public.staff_profiles
       SET ${setClauses.join(', ')}
       WHERE id = $${values.length}
       RETURNING id, username, name, email, phone, role, is_active, created_at, updated_at`,
      values
    );

    if (rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Data staff tidak ditemukan.',
      });
    }

    return res.json({
      success: true,
      message: 'Profil staff berhasil diperbarui.',
      data: rows[0],
    });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/cashier/summary?period=harian|mingguan|bulanan&date=YYYY-MM-DD
 * Rekap pendapatan berdasarkan periode dan metode pembayaran.
 */
export async function getCashierSummary(req, res, next) {
  try {
    const period = req.query.period || 'harian';
    const targetDate = req.query.date || null;

    const allowedPeriods = ['harian', 'mingguan', 'bulanan'];

    if (!allowedPeriods.includes(period)) {
      return res.status(400).json({
        success: false,
        message: 'Periode harus harian, mingguan, atau bulanan.',
      });
    }

    if (targetDate) {
      const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
      const parsedDate = new Date(`${targetDate}T00:00:00.000Z`);

      if (
        !dateRegex.test(targetDate) ||
        Number.isNaN(parsedDate.getTime()) ||
        parsedDate.toISOString().slice(0, 10) !== targetDate
      ) {
        return res.status(400).json({
          success: false,
          message: 'Format tanggal tidak valid. Gunakan YYYY-MM-DD.',
        });
      }
    }

    const { rows } = await query(
      `WITH params AS (
         SELECT
           COALESCE($1::date, CURRENT_DATE) AS target_date,
           $2::text AS period
       ),
       bounds AS (
         SELECT
           target_date,
           period,
           CASE
             WHEN period = 'mingguan'
               THEN DATE_TRUNC('week', target_date)::date
             WHEN period = 'bulanan'
               THEN DATE_TRUNC('month', target_date)::date
             ELSE target_date
           END AS start_date
         FROM params
       ),
       date_range AS (
         SELECT
           target_date,
           period,
           start_date,
           CASE
             WHEN period = 'mingguan'
               THEN (start_date + INTERVAL '1 week')::date
             WHEN period = 'bulanan'
               THEN (start_date + INTERVAL '1 month')::date
             ELSE (start_date + 1)
           END AS end_date
         FROM bounds
       ),
       order_agg AS (
         SELECT
           COALESCE(
             SUM(o.total_nominal) FILTER (
               WHERE o.payment_status = 'Lunas'
               AND o.status <> 'Dibatalkan'
               AND o.payment_method = 'Cash (Tunai)'
             ), 0
           )::int AS orders_cash,
           COALESCE(
             SUM(o.total_nominal) FILTER (
               WHERE o.payment_status = 'Lunas'
               AND o.status <> 'Dibatalkan'
               AND o.payment_method = 'Transfer Bank'
             ), 0
           )::int AS orders_transfer,
           COUNT(o.id)::int AS period_orders_count,
           COUNT(o.id) FILTER (
             WHERE o.status = 'Selesai'
           )::int AS completed_orders_count
         FROM date_range d
         LEFT JOIN public.orders o
           ON o.order_date >= d.start_date
           AND o.order_date < d.end_date
       ),
       global_active_agg AS (
         SELECT
           COUNT(*) FILTER (
             WHERE status NOT IN ('Selesai', 'Dibatalkan')
           )::int AS active_orders_count
         FROM public.orders
       ),
       member_agg AS (
         SELECT
           COALESCE(
             SUM(m.price_nominal) FILTER (
               WHERE m.payment_status = 'Lunas'
               AND m.payment_method = 'Cash (Tunai)'
             ), 0
           )::int AS member_cash,
           COALESCE(
             SUM(m.price_nominal) FILTER (
               WHERE m.payment_status = 'Lunas'
               AND m.payment_method = 'Transfer Bank'
             ), 0
           )::int AS member_transfer,
           COUNT(m.id) FILTER (
             WHERE m.payment_status = 'Lunas'
           )::int AS paid_members_count
         FROM date_range d
         LEFT JOIN public.members m
           ON m.started_at >= d.start_date
           AND m.started_at < d.end_date
       )
       SELECT
         TO_CHAR(d.target_date, 'YYYY-MM-DD') AS target_date,
         d.period,
         TO_CHAR(d.start_date, 'YYYY-MM-DD') AS start_date,
         TO_CHAR(d.end_date - 1, 'YYYY-MM-DD') AS end_date,
         oa.orders_cash,
         oa.orders_transfer,
         ma.member_cash,
         ma.member_transfer,
         ma.paid_members_count,
         oa.period_orders_count,
         ga.active_orders_count,
         oa.completed_orders_count
       FROM date_range d
       CROSS JOIN order_agg oa
       CROSS JOIN member_agg ma
       CROSS JOIN global_active_agg ga`,
      [targetDate, period]
    );

    const summary = rows[0];

    const { rows: recentCustomerRows } = await query(
      `WITH params AS (
         SELECT
           COALESCE($1::date, CURRENT_DATE) AS target_date,
           $2::text AS period
       ),
       bounds AS (
         SELECT
           CASE
             WHEN period = 'mingguan' THEN DATE_TRUNC('week', target_date)::date
             WHEN period = 'bulanan' THEN DATE_TRUNC('month', target_date)::date
             ELSE target_date
           END AS start_date,
           period
         FROM params
       ),
       date_range AS (
         SELECT
           start_date,
           CASE
             WHEN period = 'mingguan' THEN (start_date + INTERVAL '1 week')::date
             WHEN period = 'bulanan' THEN (start_date + INTERVAL '1 month')::date
             ELSE (start_date + 1)
           END AS end_date
         FROM bounds
       )
       SELECT o.receipt_code, o.customer_name, TO_CHAR(o.order_date, 'YYYY-MM-DD') AS order_date
       FROM public.orders o
       CROSS JOIN date_range d
       WHERE o.order_date >= d.start_date
         AND o.order_date < d.end_date
       ORDER BY o.created_at DESC
       LIMIT 50`,
      [targetDate, period]
    );

    const totalCash = summary.orders_cash + summary.member_cash;
    const totalTransfer = summary.orders_transfer + summary.member_transfer;
    const ordersRevenue = summary.orders_cash + summary.orders_transfer;
    const memberRevenue = summary.member_cash + summary.member_transfer;

    return res.json({
      success: true,
      data: {
        period: summary.period,
        date: summary.target_date,
        startDate: summary.start_date,
        endDate: summary.end_date,
        dailyRevenue: totalCash + totalTransfer,
        ordersRevenue,
        memberRevenue,
        paidMembersCount: summary.paid_members_count,
        totalCash,
        totalTransfer,
        periodOrdersCount: summary.period_orders_count,
        recentCustomers: recentCustomerRows,
        activeOrdersCount: summary.active_orders_count,
        completedOrdersCount: summary.completed_orders_count,
      },
    });
  } catch (err) {
    next(err);
  }
}
