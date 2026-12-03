import { query } from '../config/db.js';
import { supabase } from '../config/supabase.js';
import { generateCode } from '../utils/helpers.js';

// ==================== BAGIAN ORANG 1 (PUBLIK) ====================

/**
 * POST /api/members
 * Pendaftaran member baru oleh pelanggan (status awal `pending`).
 */
export async function registerMember(req, res, next) {
  try {
    const { name, phone, paymentMethod = 'Cash (Tunai)' } = req.body;

    if (!name?.trim() || !phone?.trim()) {
      return res.status(400).json({
        success: false,
        message: 'name dan phone wajib diisi.',
      });
    }

    if (paymentMethod === 'Transfer Bank' && !req.file) {
      return res.status(400).json({
        success: false,
        message: 'Bukti transfer wajib diunggah untuk pembayaran Transfer Bank.',
      });
    }

    let paymentProofUrl = null;
    if (paymentMethod === 'Transfer Bank' && req.file) {
      const ext = req.file.originalname?.split('.').pop()?.toLowerCase() || 'jpg';
      const filePath = `proofs/member-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
      const { error: uploadErr } = await supabase.storage
        .from('payment-proofs')
        .upload(filePath, req.file.buffer, {
          contentType: req.file.mimetype,
          upsert: false,
        });
      if (uploadErr) throw uploadErr;
      paymentProofUrl = filePath;
    }

    const memberCode = generateCode('MEM', 5);
    const { rows } = await query(
      `INSERT INTO public.members
        (member_code, name, phone, price_nominal, payment_method, payment_status, payment_proof_url, status, started_at, expires_at)
       VALUES ($1, $2, $3, 150000, $4, 'Belum Lunas', $5, 'pending', CURRENT_DATE, (CURRENT_DATE + INTERVAL '30 days')::DATE)
       RETURNING *`,
      [memberCode, name.trim(), phone.trim(), paymentMethod, paymentProofUrl]
    );

    return res.status(201).json({
      success: true,
      message: 'Pendaftaran member berhasil dikirim dan menunggu verifikasi kasir.',
      data: rows[0],
    });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/members/check?phone=08xxx
 * Mengecek apakah nomor WhatsApp punya keanggotaan aktif via direct PostgreSQL.
 */
export async function checkMemberStatus(req, res, next) {
  try {
    const phone = req.query.phone;
    if (!phone?.trim()) {
      return res.status(400).json({
        success: false,
        message: 'Parameter query phone wajib diisi.',
      });
    }

    const { rows } = await query(
      `SELECT member_code, name, status, expires_at
       FROM public.members
       WHERE regexp_replace(phone, '[^0-9]', '', 'g') = regexp_replace($1, '[^0-9]', '', 'g')
         AND status = 'active'
         AND expires_at >= CURRENT_DATE
       ORDER BY expires_at DESC
       LIMIT 1`,
      [phone.trim()]
    );

    return res.json({
      success: true,
      isActive: rows.length > 0,
      data: rows.length > 0 ? rows[0] : null,
    });
  } catch (err) {
    next(err);
  }
}

// ==================== BAGIAN ORANG 2 (CRUD KASIR) ====================

/**
 * GET /api/cashier/members
 * Melihat semua data member untuk diverifikasi kasir.
 */
export async function getAllMembers(_req, res, next) {
  try {
    const { rows } = await query(
      `SELECT * FROM public.members ORDER BY created_at DESC`
    );
    return res.json({ success: true, data: rows });
  } catch (err) {
    next(err);
  }
}

/**
 * PATCH /api/cashier/members/:id
 * Mengubah status member / status pembayaran oleh kasir.
 */
export async function updateMemberById(req, res, next) {
  try {
    const { id } = req.params;
    const { status, paymentStatus, expiresAt } = req.body;

    const setClauses = [];
    const values = [];

    if (status) {
      values.push(status);
      setClauses.push(`status = $${values.length}`);
    }
    if (paymentStatus) {
      values.push(paymentStatus);
      setClauses.push(`payment_status = $${values.length}`);
    }
    if (expiresAt) {
      values.push(expiresAt);
      setClauses.push(`expires_at = $${values.length}`);
    }

    if (setClauses.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'status, paymentStatus, atau expiresAt wajib diisi.',
      });
    }

    values.push(id);
    const { rows } = await query(
      `UPDATE public.members
       SET ${setClauses.join(', ')}
       WHERE id = $${values.length}
       RETURNING *`,
      values
    );

    if (rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Member tidak ditemukan.' });
    }

    return res.json({ success: true, data: rows[0] });
  } catch (err) {
    next(err);
  }
}

/**
 * DELETE /api/cashier/members/:id
 * Menghapus data member oleh kasir.
 */
export async function deleteMemberById(req, res, next) {
  try {
    const { id } = req.params;
    const { rowCount } = await query(`DELETE FROM public.members WHERE id = $1`, [id]);

    if (rowCount === 0) {
      return res.status(404).json({ success: false, message: 'Member tidak ditemukan.' });
    }

    return res.json({ success: true, message: 'Member berhasil dihapus.' });
  } catch (err) {
    next(err);
  }
}
