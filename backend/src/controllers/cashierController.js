import { query } from '../config/db.js';
import { supabase } from '../config/supabase.js';

// ==================== BAGIAN ORANG 2 (PORTAL KASIR) ====================

/**
 * POST /api/cashier/login
 * Login kasir menggunakan Supabase Auth (Email + Password).
 */
export async function loginCashier(req, res, next) {
  try {
    const { email, password } = req.body;

    if (!email?.trim() || !password) {
      return res.status(400).json({
        success: false,
        message: 'Email dan password wajib diisi.',
      });
    }

    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });

    if (error) {
      return res.status(401).json({
        success: false,
        message: error.message || 'Email atau password salah.',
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
        },
      },
    });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/cashier/profile
 * Mengambil profil akun kasir yang sedang login.
 */
export async function getCashierProfile(req, res) {
  return res.json({
    success: true,
    data: {
      id: req.user.id,
      email: req.user.email,
      role: req.user.app_metadata?.role,
      lastSignInAt: req.user.last_sign_in_at,
    },
  });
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

    // Validasi tanggal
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
       )
       SELECT
         TO_CHAR(d.target_date, 'YYYY-MM-DD') AS target_date,
         d.period,
         TO_CHAR(d.start_date, 'YYYY-MM-DD') AS start_date,
         TO_CHAR(d.end_date - 1, 'YYYY-MM-DD') AS end_date,

         COALESCE(
           SUM(o.total_nominal) FILTER (
             WHERE o.payment_status = 'Lunas'
             AND o.payment_method = 'Cash (Tunai)'
           ), 0
         )::int AS total_cash,

         COALESCE(
           SUM(o.total_nominal) FILTER (
             WHERE o.payment_status = 'Lunas'
             AND o.payment_method = 'Transfer Bank'
           ), 0
         )::int AS total_transfer,

         COUNT(o.id) FILTER (
           WHERE o.status <> 'Selesai'
         )::int AS active_orders_count,

         COUNT(o.id) FILTER (
           WHERE o.status = 'Selesai'
         )::int AS completed_orders_count

       FROM date_range d
       LEFT JOIN public.orders o
         ON o.order_date >= d.start_date
         AND o.order_date < d.end_date
       GROUP BY
         d.target_date,
         d.period,
         d.start_date,
         d.end_date`,
      [targetDate, period]
    );

    const summary = rows[0];

    return res.json({
      success: true,
      data: {
        period: summary.period,
        date: summary.target_date,
        startDate: summary.start_date,
        endDate: summary.end_date,
        dailyRevenue: summary.total_cash + summary.total_transfer,
        totalCash: summary.total_cash,
        totalTransfer: summary.total_transfer,
        activeOrdersCount: summary.active_orders_count,
        completedOrdersCount: summary.completed_orders_count,
      },
    });
  } catch (err) {
    next(err);
  }
}