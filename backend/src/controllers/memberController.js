import { query } from '../config/db.js';
import { supabase } from '../config/supabase.js';
import { generateCode } from '../utils/helpers.js';

// ==================== BAGIAN ORANG 1 (PUBLIK) ====================

/**
 * POST /api/members
 * Pendaftaran member baru oleh pelanggan.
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

    if (!['Cash (Tunai)', 'Transfer Bank'].includes(paymentMethod)) {
      return res.status(400).json({
        success: false,
        message: 'Metode pembayaran tidak valid.',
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
      const ext =
        req.file.originalname?.split('.').pop()?.toLowerCase() || 'jpg';

      const filePath = `proofs/member-${Date.now()}-${Math.random()
        .toString(36)
        .slice(2, 8)}.${ext}`;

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
        (
          member_code,
          name,
          phone,
          price_nominal,
          payment_method,
          payment_status,
          payment_proof_url,
          status,
          started_at,
          expires_at
        )
       VALUES ($1, $2, $3, 150000, $4, 'Belum Lunas', $5, 'pending', NULL, NULL)
       RETURNING *`,
      [
        memberCode,
        name.trim(),
        phone.trim(),
        paymentMethod,
        paymentProofUrl,
      ]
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
 * Mengecek keanggotaan aktif.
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
       WHERE regexp_replace(phone, '[^0-9]', '', 'g') =
             regexp_replace($1, '[^0-9]', '', 'g')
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
 * Melihat semua data member.
 */
export async function getAllMembers(_req, res, next) {
  try {
    const { rows } = await query(
      `SELECT * FROM public.members ORDER BY created_at DESC`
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
 * GET /api/cashier/members/:id/proof
 * Mengambil signed URL bukti transfer member.
 */
export async function getMemberPaymentProof(req, res, next) {
  try {
    const { id } = req.params;

    const { rows } = await query(
      `SELECT payment_proof_url
       FROM public.members
       WHERE id = $1`,
      [id]
    );

    if (rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Member tidak ditemukan.',
      });
    }

    const proofPath = rows[0].payment_proof_url;

    if (!proofPath) {
      return res.status(404).json({
        success: false,
        message: 'Member ini tidak memiliki bukti transfer.',
      });
    }

    const { data, error } = await req.supabase.storage
      .from('payment-proofs')
      .createSignedUrl(proofPath, 60);

    if (error) throw error;

    return res.json({
      success: true,
      data: {
        proofUrl: data.signedUrl,
      },
    });
  } catch (err) {
    next(err);
  }
}

/**
 * PATCH /api/cashier/members/:id
 * Mengubah status member dan pembayaran.
 */
export async function updateMemberById(req, res, next) {
  try {
    const { id } = req.params;
    const { status, paymentStatus } = req.body;

    const allowedStatus = ['pending', 'active', 'expired'];
    const allowedPaymentStatus = ['Lunas', 'Belum Lunas'];

    if (!status && !paymentStatus) {
      return res.status(400).json({
        success: false,
        message: 'status atau paymentStatus wajib diisi.',
      });
    }

    if (status && !allowedStatus.includes(status)) {
      return res.status(400).json({
        success: false,
        message: 'Status member tidak valid.',
      });
    }

    if (
      paymentStatus &&
      !allowedPaymentStatus.includes(paymentStatus)
    ) {
      return res.status(400).json({
        success: false,
        message: 'Status pembayaran tidak valid.',
      });
    }

    // Ambil data member sebelum melakukan perubahan.
    const current = await query(
      `SELECT * FROM public.members WHERE id = $1`,
      [id]
    );

    if (current.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Member tidak ditemukan.',
      });
    }

    const member = current.rows[0];

    const finalPaymentStatus =
      paymentStatus || member.payment_status;

    const finalStatus = status || member.status;

    // Member tidak boleh aktif jika belum lunas.
    if (
      finalStatus === 'active' &&
      finalPaymentStatus !== 'Lunas'
    ) {
      return res.status(400).json({
        success: false,
        message: 'Member belum melunasi pembayaran.',
      });
    }

    // Masa aktif dimulai hanya saat pertama kali berubah menjadi active.
    const activate =
      finalStatus === 'active' &&
      member.status !== 'active';

    const { rows } = await query(
      `UPDATE public.members
       SET
         payment_status = $1,
         status = $2,
         started_at = CASE
           WHEN $3 THEN CURRENT_DATE
           ELSE started_at
         END,
         expires_at = CASE
           WHEN $3 THEN (CURRENT_DATE + INTERVAL '30 days')::DATE
           ELSE expires_at
         END
       WHERE id = $4
       RETURNING *`,
      [
        finalPaymentStatus,
        finalStatus,
        activate,
        id,
      ]
    );

    return res.json({
      success: true,
      message: 'Data member berhasil diperbarui.',
      data: rows[0],
    });
  } catch (err) {
    next(err);
  }
}

/**
 * DELETE /api/cashier/members/:id
 * Menghapus data member.
 */
export async function deleteMemberById(req, res, next) {
  try {
    const { id } = req.params;

    const { rowCount } = await query(
      `DELETE FROM public.members WHERE id = $1`,
      [id]
    );

    if (rowCount === 0) {
      return res.status(404).json({
        success: false,
        message: 'Member tidak ditemukan.',
      });
    }

    return res.json({
      success: true,
      message: 'Member berhasil dihapus.',
    });
  } catch (err) {
    next(err);
  }
}