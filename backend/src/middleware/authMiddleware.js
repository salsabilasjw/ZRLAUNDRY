import { isDbConfigured, query } from '../config/db.js';
import {
  createUserSupabaseClient,
  supabase,
  supabaseAdmin,
} from '../config/supabase.js';
import { verifyStaffToken } from '../utils/staffToken.js';

const ALLOWED_STAFF_ROLES = ['owner', 'admin', 'cashier'];

const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_ATTEMPTS = 10;
const loginAttemptsByIp = new Map();

/**
 * Rate limiter sederhana berbasis memori untuk mencegah brute-force login staff.
 */
export function loginRateLimiter(req, res, next) {
  const now = Date.now();
  const ip =
    req.headers['x-forwarded-for']?.split(',')[0]?.trim() ||
    req.ip ||
    'unknown';

  const record = loginAttemptsByIp.get(ip);

  if (!record || now > record.resetAt) {
    loginAttemptsByIp.set(ip, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
    return next();
  }

  if (record.count >= LOGIN_MAX_ATTEMPTS) {
    const retryAfterSec = Math.max(1, Math.ceil((record.resetAt - now) / 1000));
    res.set('Retry-After', String(retryAfterSec));
    return res.status(429).json({
      success: false,
      message: `Terlalu banyak percobaan login. Coba lagi dalam ${Math.ceil(retryAfterSec / 60)} menit.`,
    });
  }

  record.count += 1;
  return next();
}

// Middleware proteksi JWT khusus Owner, Admin & Kasir
export async function requireCashierAuth(req, res, next) {
  try {
    const authHeader = req.headers.authorization || '';

    if (!authHeader.startsWith('Bearer ')) {
      return res.status(401).json({
        success: false,
        message: 'Token otorisasi kasir diperlukan.',
      });
    }

    const token = authHeader.slice(7).trim();

    if (!token) {
      return res.status(401).json({
        success: false,
        message: 'Token tidak boleh kosong.',
      });
    }

    // 1. Verifikasi token internal staff_profiles terlebih dahulu
    const staffPayload = verifyStaffToken(token);
    if (staffPayload?.id) {
      if (!isDbConfigured) {
        return res.status(503).json({
          success: false,
          message:
            'Database belum dikonfigurasi. Isi password di backend/.env.',
        });
      }

      const { rows } = await query(
        `SELECT id, username, name, email, phone, role, is_active
         FROM public.staff_profiles
         WHERE id = $1
         LIMIT 1`,
        [staffPayload.id]
      );

      if (rows.length === 0) {
        return res.status(401).json({
          success: false,
          message: 'Akun staff tidak ditemukan.',
        });
      }

      const staff = rows[0];
      if (!staff.is_active) {
        return res.status(403).json({
          success: false,
          message: 'Akun Anda sedang dinonaktifkan oleh Owner.',
        });
      }

      if (!ALLOWED_STAFF_ROLES.includes(staff.role)) {
        return res.status(403).json({
          success: false,
          message: 'Akses khusus owner, admin, atau kasir.',
        });
      }

      req.user = { id: staff.id, username: staff.username, email: staff.email };
      req.staff = staff;
      req.accessToken = token;
      req.supabase = supabaseAdmin || supabase;
      return next();
    }

    // 2. Fallback opsional jika login menggunakan token Supabase Auth
    const { data, error } = await supabase.auth.getUser(token);
    if (error || !data?.user) {
      return res.status(401).json({
        success: false,
        message: 'Sesi kasir tidak valid atau sudah kedaluwarsa.',
      });
    }

    const metaRole = data.user.app_metadata?.role;
    if (!ALLOWED_STAFF_ROLES.includes(metaRole)) {
      return res.status(403).json({
        success: false,
        message: 'Akses khusus owner, admin, atau kasir.',
      });
    }

    req.user = data.user;
    req.staff = {
      id: data.user.id,
      username: data.user.email?.split('@')[0] || 'staff',
      name: data.user.email?.split('@')[0] || 'Staff',
      email: data.user.email,
      phone: '-',
      role: metaRole,
      is_active: true,
    };
    req.accessToken = token;
    req.supabase = createUserSupabaseClient(token);

    next();
  } catch (err) {
    next(err);
  }
}

// Middleware khusus Owner & Admin (keuangan, perbaikan layanan, hapus member)
export function requireAdminOrOwner(req, res, next) {
  if (!['owner', 'admin'].includes(req.staff?.role)) {
    return res.status(403).json({
      success: false,
      message: 'Akses ditolak. Fitur ini khusus untuk Owner atau Admin.',
    });
  }
  next();
}

// Middleware khusus Owner (kelola akun staff)
export function requireOwnerRole(req, res, next) {
  if (req.staff?.role !== 'owner') {
    return res.status(403).json({
      success: false,
      message: 'Akses ditolak. Fitur ini khusus untuk Owner.',
    });
  }
  next();
}

// Middleware proteksi JWT khusus Member Pelanggan
export function requireMemberAuth(req, res, next) {
  const authHeader = req.headers.authorization || '';

  if (!authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      success: false,
      message: 'Silakan login member terlebih dahulu.',
    });
  }

  const token = authHeader.slice(7).trim();
  const payload = verifyStaffToken(token);

  if (!payload || payload.type !== 'member' || !payload.phone) {
    return res.status(401).json({
      success: false,
      message: 'Sesi member tidak valid atau sudah berakhir. Silakan login kembali.',
    });
  }

  req.memberAuth = {
    memberId: payload.memberId,
    phone: payload.phone,
  };

  return next();
}
