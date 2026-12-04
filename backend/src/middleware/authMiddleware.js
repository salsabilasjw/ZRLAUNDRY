import {
  createUserSupabaseClient,
  supabase,
} from '../config/supabase.js';

// Middleware proteksi JWT khusus kasir
export async function requireCashierAuth(req, res, next) {
  try {
    const authHeader = req.headers.authorization || '';

    // Periksa Bearer token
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

    // Verifikasi token ke Supabase
    const { data, error } = await supabase.auth.getUser(token);

    if (error || !data?.user) {
      return res.status(401).json({
        success: false,
        message: 'Sesi kasir tidak valid atau sudah kedaluwarsa.',
      });
    }

    // Periksa role akun
    if (data.user.app_metadata?.role !== 'cashier') {
      return res.status(403).json({
        success: false,
        message: 'Akses khusus kasir.',
      });
    }

    // Simpan informasi user untuk controller
    req.user = data.user;
    req.accessToken = token;
    req.supabase = createUserSupabaseClient(token);

    next();
  } catch (err) {
    next(err);
  }
}