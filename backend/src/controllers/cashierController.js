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
 * Mengambil profil akun kasir yang sedang login (terautentikasi JWT).
 */
export async function getCashierProfile(req, res) {
  return res.json({
    success: true,
    data: {
      id: req.user.id,
      email: req.user.email,
      role: req.user.role,
      lastSignInAt: req.user.last_sign_in_at,
    },
  });
}

/**
 * GET /api/cashier/summary?date=YYYY-MM-DD
 * Rekap pendapatan kasir (Cash vs Transfer) langsung via agregasi SQL PostgreSQL.
 */
export async function getCashierSummary(req, res, next) {
  try {
    const targetDate = req.query.date || new Date().toISOString().split('T')[0];

    const { rows } = await query(
      `SELECT
         COALESCE(SUM(CASE WHEN order_date = $1 AND payment_status = 'Lunas' AND payment_method ILIKE '%Cash%' THEN total_nominal ELSE 0 END), 0)::int AS total_cash,
         COALESCE(SUM(CASE WHEN order_date = $1 AND payment_status = 'Lunas' AND payment_method ILIKE '%Transfer%' THEN total_nominal ELSE 0 END), 0)::int AS total_transfer,
         COUNT(*) FILTER (WHERE status <> 'Selesai')::int AS active_orders_count,
         COUNT(*) FILTER (WHERE status = 'Selesai')::int AS completed_orders_count
       FROM public.orders`,
      [targetDate]
    );

    const summary = rows[0];
    return res.json({
      success: true,
      data: {
        date: targetDate,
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
