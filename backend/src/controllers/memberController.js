import { query } from '../config/db.js';
import { supabase } from '../config/supabase.js';
import { generateCode } from '../utils/helpers.js';
import { signStaffToken } from '../utils/staffToken.js';

const MEMBER_PUBLIC_COLUMNS = `
  id, member_code, name, phone, price_nominal,
  payment_method, payment_status, payment_proof_url,
  status,
  quota_kg::float8 AS quota_kg,
  used_kg::float8 AS used_kg,
  GREATEST(0, quota_kg - used_kg)::float8 AS remaining_kg,
  started_at, expires_at, created_at
`;

async function uploadMemberProofFile(file) {
  if (!file) return null;

  const ext = file.originalname?.split('.').pop()?.toLowerCase() || 'jpg';
  const filePath = `proofs/member-${Date.now()}-${Math.random()
    .toString(36)
    .slice(2, 8)}.${ext}`;

  const { error: uploadErr } = await supabase.storage
    .from('payment-proofs')
    .upload(filePath, file.buffer, {
      contentType: file.mimetype,
      upsert: false,
    });

  if (uploadErr) throw uploadErr;
  return filePath;
}

// ==================== PUBLIK ====================

/**
 * POST /api/members
 * Pendaftaran member baru oleh pelanggan (dengan kata sandi + pembayaran).
 */
export async function registerMember(req, res, next) {
  try {
    const {
      name,
      phone,
      password,
      paymentMethod = 'Cash (Tunai)',
    } = req.body;

    if (!name?.trim() || !phone?.trim()) {
      return res.status(400).json({
        success: false,
        message: 'Nama lengkap dan nomor WhatsApp wajib diisi.',
      });
    }

    if (!password || String(password).length < 4) {
      return res.status(400).json({
        success: false,
        message: 'Kata sandi member wajib diisi (minimal 4 karakter).',
      });
    }

    // Cegah pendaftaran ganda jika nomor WA masih punya kuota aktif atau menunggu verifikasi
    const { rows: existingMemberRows } = await query(
      `SELECT member_code, status, quota_kg::float8 AS quota_kg, used_kg::float8 AS used_kg
       FROM public.members
       WHERE regexp_replace(regexp_replace(phone, '[^0-9]', '', 'g'), '^62', '0') =
             regexp_replace(regexp_replace($1, '[^0-9]', '', 'g'), '^62', '0')
         AND (
           (status = 'active' AND used_kg < quota_kg)
           OR status = 'pending'
         )
       ORDER BY created_at DESC
       LIMIT 1`,
      [phone.trim()]
    );

    if (existingMemberRows.length > 0) {
      const existing = existingMemberRows[0];
      if (existing.status === 'active') {
        const remKg = Math.max(0, existing.quota_kg - existing.used_kg);
        return res.status(409).json({
          success: false,
          message: `Nomor WhatsApp ini sudah terdaftar sebagai member aktif (${existing.member_code}) dengan sisa kuota ${remKg} kg. Silakan login member.`,
        });
      }
      return res.status(409).json({
        success: false,
        message: `Pendaftaran member untuk nomor ini (${existing.member_code}) sedang menunggu verifikasi kasir. Silakan login member untuk memantau status.`,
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

    const paymentProofUrl =
      paymentMethod === 'Transfer Bank'
        ? await uploadMemberProofFile(req.file)
        : null;

    const memberCode = generateCode('MEM', 5);

    const { rows } = await query(
      `INSERT INTO public.members
        (
          member_code,
          name,
          phone,
          password_hash,
          price_nominal,
          payment_method,
          payment_status,
          payment_proof_url,
          status,
          quota_kg,
          used_kg,
          expires_at
        )
       VALUES ($1, $2, $3, crypt($4, gen_salt('bf')), 150000, $5, 'Belum Lunas', $6, 'pending', 60, 0, NULL)
       RETURNING ${MEMBER_PUBLIC_COLUMNS}`,
      [
        memberCode,
        name.trim(),
        phone.trim(),
        String(password),
        paymentMethod,
        paymentProofUrl,
      ]
    );

    const createdMember = rows[0];
    const accessToken = signStaffToken({
      type: 'member',
      memberId: createdMember.id,
      phone: createdMember.phone,
    });

    return res.status(201).json({
      success: true,
      message: 'Pendaftaran member berhasil dikirim dan menunggu verifikasi kasir.',
      data: createdMember,
      accessToken,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/members/login
 * Login member menggunakan nomor WhatsApp + kata sandi.
 */
export async function loginMember(req, res, next) {
  try {
    const { phone, password } = req.body;

    if (!phone?.trim() || !password) {
      return res.status(400).json({
        success: false,
        message: 'Nomor WhatsApp dan kata sandi wajib diisi.',
      });
    }

    const { rows } = await query(
      `SELECT ${MEMBER_PUBLIC_COLUMNS},
              (password_hash IS NOT NULL) AS has_password,
              (password_hash IS NOT NULL AND password_hash = crypt($2, password_hash)) AS password_match
       FROM public.members
       WHERE regexp_replace(regexp_replace(phone, '[^0-9]', '', 'g'), '^62', '0') =
             regexp_replace(regexp_replace($1, '[^0-9]', '', 'g'), '^62', '0')
       ORDER BY created_at DESC
       LIMIT 1`,
      [phone.trim(), String(password)]
    );

    if (rows.length === 0) {
      return res.status(401).json({
        success: false,
        message: 'Nomor WhatsApp belum terdaftar sebagai member.',
      });
    }

    const memberRow = rows[0];

    if (!memberRow.has_password) {
      return res.status(401).json({
        success: false,
        message:
          'Akun member lama belum memiliki kata sandi. Silakan daftar paket member baru atau hubungi kasir.',
      });
    }

    if (!memberRow.password_match) {
      return res.status(401).json({
        success: false,
        message: 'Nomor WhatsApp atau kata sandi salah.',
      });
    }

    const { has_password: _hp, password_match: _pm, ...member } = memberRow;

    const accessToken = signStaffToken({
      type: 'member',
      memberId: member.id,
      phone: member.phone,
    });

    return res.json({
      success: true,
      message: 'Login member berhasil.',
      data: {
        accessToken,
        member,
      },
    });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/members/me
 * Mengambil profil paket member terbaru, riwayat langganan, dan riwayat pesanan.
 */
export async function getMemberProfile(req, res, next) {
  try {
    const { phone } = req.memberAuth;

    const { rows: history } = await query(
      `SELECT ${MEMBER_PUBLIC_COLUMNS}
       FROM public.members
       WHERE regexp_replace(regexp_replace(phone, '[^0-9]', '', 'g'), '^62', '0') =
             regexp_replace(regexp_replace($1, '[^0-9]', '', 'g'), '^62', '0')
       ORDER BY created_at DESC`,
      [phone]
    );

    if (history.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Data member tidak ditemukan.',
      });
    }

    const latestMember = history[0];
    const hasPending = history.some((m) => m.status === 'pending');
    const hasActiveQuota = history.some(
      (m) => m.status === 'active' && Number(m.remaining_kg) > 0
    );

    const { rows: orders } = await query(
      `SELECT receipt_code, service_name, qty::float8 AS qty,
              total_nominal, is_member_free, member_used_kg::float8 AS member_used_kg,
              status, payment_status, payment_method, order_date, created_at
       FROM public.orders
       WHERE regexp_replace(regexp_replace(customer_phone, '[^0-9]', '', 'g'), '^62', '0') =
             regexp_replace(regexp_replace($1, '[^0-9]', '', 'g'), '^62', '0')
       ORDER BY created_at DESC
       LIMIT 15`,
      [phone]
    );

    return res.json({
      success: true,
      data: {
        member: latestMember,
        isActive:
          latestMember.status === 'active' &&
          Number(latestMember.remaining_kg) > 0,
        canResubscribe: !hasPending && !hasActiveQuota,
        history,
        orders,
      },
    });
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/members/resubscribe
 * Fitur berlangganan ulang paket 60 Kg (Rp 150.000) dari dalam dashboard member.
 */
export async function resubscribeMember(req, res, next) {
  try {
    const { phone } = req.memberAuth;
    const { paymentMethod = 'Cash (Tunai)' } = req.body;

    const { rows: existingRows } = await query(
      `SELECT id, member_code, name, phone, password_hash, status,
              quota_kg::float8 AS quota_kg, used_kg::float8 AS used_kg
       FROM public.members
       WHERE regexp_replace(regexp_replace(phone, '[^0-9]', '', 'g'), '^62', '0') =
             regexp_replace(regexp_replace($1, '[^0-9]', '', 'g'), '^62', '0')
       ORDER BY created_at DESC
       LIMIT 1`,
      [phone]
    );

    if (existingRows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Akun member tidak ditemukan.',
      });
    }

    const latest = existingRows[0];

    if (latest.status === 'pending') {
      return res.status(409).json({
        success: false,
        message: `Pengajuan paket Anda (${latest.member_code}) masih menunggu verifikasi kasir.`,
      });
    }

    if (
      latest.status === 'active' &&
      Number(latest.used_kg) < Number(latest.quota_kg)
    ) {
      const remKg = Math.max(
        0,
        Number((latest.quota_kg - latest.used_kg).toFixed(2))
      );
      return res.status(409).json({
        success: false,
        message: `Paket member Anda masih aktif dengan sisa kuota ${remKg} kg. Berlangganan ulang tersedia setelah kuota habis.`,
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

    const paymentProofUrl =
      paymentMethod === 'Transfer Bank'
        ? await uploadMemberProofFile(req.file)
        : null;

    const memberCode = generateCode('MEM', 5);

    const { rows } = await query(
      `INSERT INTO public.members
        (
          member_code,
          name,
          phone,
          password_hash,
          price_nominal,
          payment_method,
          payment_status,
          payment_proof_url,
          status,
          quota_kg,
          used_kg,
          expires_at
        )
       VALUES ($1, $2, $3, $4, 150000, $5, 'Belum Lunas', $6, 'pending', 60, 0, NULL)
       RETURNING ${MEMBER_PUBLIC_COLUMNS}`,
      [
        memberCode,
        latest.name,
        latest.phone,
        latest.password_hash,
        paymentMethod,
        paymentProofUrl,
      ]
    );

    return res.status(201).json({
      success: true,
      message:
        'Pengajuan berlangganan ulang (60 Kg - Rp 150.000) berhasil dikirim dan menunggu verifikasi kasir.',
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
      `SELECT id, member_code, name, status,
              quota_kg::float8 AS quota_kg,
              used_kg::float8 AS used_kg,
              GREATEST(0, quota_kg - used_kg)::float8 AS remaining_kg
       FROM public.members
       WHERE regexp_replace(regexp_replace(phone, '[^0-9]', '', 'g'), '^62', '0') =
             regexp_replace(regexp_replace($1, '[^0-9]', '', 'g'), '^62', '0')
         AND status = 'active'
         AND used_kg < quota_kg
       ORDER BY created_at DESC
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

// ==================== CRUD KASIR ====================

/**
 * GET /api/cashier/members
 * Melihat semua data member.
 */
export async function getAllMembers(_req, res, next) {
  try {
    const { rows } = await query(
      `SELECT ${MEMBER_PUBLIC_COLUMNS}
       FROM public.members
       ORDER BY created_at DESC`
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

    if (error) {
      return res.status(400).json({
        success: false,
        message:
          'Gagal membuka bukti transfer privat. Pastikan SUPABASE_SECRET_KEY sudah diisi di backend/.env.',
      });
    }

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

    // Member yang kuotanya sudah habis (expired) tidak boleh dihidupkan ulang; wajib isi ulang paket baru.
    if (
      finalStatus === 'active' &&
      (member.status === 'expired' ||
        Number(member.used_kg || 0) >= Number(member.quota_kg || 60))
    ) {
      return res.status(400).json({
        success: false,
        message:
          'Member yang kuota 60 kg-nya sudah habis tidak dapat dihidupkan ulang. Pelanggan harus isi ulang / daftar paket baru.',
      });
    }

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

    // Aktivasi kuota penuh 60 kg hanya berlaku untuk pendaftaran baru (pending -> active).
    const activate =
      finalStatus === 'active' &&
      member.status === 'pending';

    const { rows } = await query(
      `UPDATE public.members
       SET
         payment_status = $1,
         status = $2,
         started_at = CASE
           WHEN $3 THEN CURRENT_DATE
           ELSE started_at
         END,
         quota_kg = CASE
           WHEN $3 THEN 60
           ELSE quota_kg
         END,
         used_kg = CASE
           WHEN $3 THEN 0
           ELSE used_kg
         END,
         expires_at = NULL
       WHERE id = $4
       RETURNING ${MEMBER_PUBLIC_COLUMNS}`,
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