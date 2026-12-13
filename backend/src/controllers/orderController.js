import { query } from '../config/db.js';
import { supabase } from '../config/supabase.js';
import {
  applyMemberQuotaUsage,
  calculateMemberOrderPricing,
  findActiveMemberByPhone,
  generateCode,
  parseServiceOption,
} from '../utils/helpers.js';

// ==================== HELPER ====================

async function uploadProofBuffer(file) {
  const ext = file.originalname?.split('.').pop()?.toLowerCase() || 'jpg';

  const filePath = `proofs/${Date.now()}-${Math.random()
    .toString(36)
    .slice(2, 8)}.${ext}`;

  const { error } = await supabase.storage
    .from('payment-proofs')
    .upload(filePath, file.buffer, {
      contentType: file.mimetype,
      upsert: false,
    });

  if (error) throw error;

  return filePath;
}

function isValidDate(date) {
  if (typeof date !== 'string') return false;

  const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
  const parsedDate = new Date(`${date}T00:00:00.000Z`);

  return (
    dateRegex.test(date) &&
    !Number.isNaN(parsedDate.getTime()) &&
    parsedDate.toISOString().slice(0, 10) === date
  );
}

const ALLOWED_STATUSES = [
  'Menjemput',
  'Pending',
  'Sedang Proses',
  'Selesai',
  'Diantar',
  'Dibatalkan',
];

const ALLOWED_PAYMENT_STATUSES = [
  'Lunas',
  'Belum Lunas',
];

const ALLOWED_PAYMENT_METHODS = [
  'Cash (Tunai)',
  'Transfer Bank',
];

// ==================== PUBLIK ====================

/**
 * POST /api/orders
 * Membuat pesanan online pelanggan.
 */
export async function createOrder(req, res, next) {
  try {
    const {
      customerName,
      customerPhone = '-',
      service,
      qty = 1,
      paymentMethod = 'Cash (Tunai)',
      notes = null,
    } = req.body;

    if (
      typeof customerName !== 'string' ||
      !customerName.trim() ||
      typeof service !== 'string' ||
      !service.trim()
    ) {
      return res.status(400).json({
        success: false,
        message: 'customerName dan service wajib diisi.',
      });
    }

    if (!ALLOWED_PAYMENT_METHODS.includes(paymentMethod)) {
      return res.status(400).json({
        success: false,
        message: 'Metode pembayaran tidak valid.',
      });
    }

    const numericQty = Number(qty);

    if (!Number.isFinite(numericQty) || numericQty <= 0) {
      return res.status(400).json({
        success: false,
        message: 'Qty harus berupa angka lebih dari 0.',
      });
    }

    const { serviceName, unitPrice } = parseServiceOption(service);
    const activeMember = await findActiveMemberByPhone(query, customerPhone);
    const pricing = calculateMemberOrderPricing({
      serviceName,
      unitPrice,
      qty: numericQty,
      isActiveMember: Boolean(activeMember),
      remainingKg: activeMember?.remaining_kg || 0,
    });

    const isMemberFree = pricing.isMemberFree;

    if (!isMemberFree && paymentMethod === 'Transfer Bank' && !req.file) {
      return res.status(400).json({
        success: false,
        message: 'Bukti transfer wajib diunggah untuk metode Transfer Bank.',
      });
    }

    const cleanNotes =
      typeof notes === 'string' && notes.trim() ? notes.trim() : null;

    let paymentProofUrl = null;

    if (!isMemberFree && paymentMethod === 'Transfer Bank' && req.file) {
      paymentProofUrl = await uploadProofBuffer(req.file);
    }

    const receiptCode = generateCode('ZRL', 4);
    const finalUnitPrice = pricing.finalUnitPrice;
    const totalNominal = pricing.totalNominal;

    const paymentStatus = isMemberFree ? 'Lunas' : 'Belum Lunas';

    const { rows } = await query(
      `INSERT INTO public.orders
        (
          receipt_code, source, customer_name, customer_phone,
          service_name, qty, unit_price, total_nominal,
          is_member_free, member_id, member_used_kg,
          status, payment_status, payment_method, payment_proof_url, order_date, notes
        )
       VALUES (
          $1, 'online', $2, $3, $4, $5, $6, $7,
          $8, $9, $10, 'Pending', $11, $12, $13, CURRENT_DATE, $14
       )
       RETURNING *`,
      [
        receiptCode,
        customerName.trim(),
        customerPhone?.trim() || '-',
        serviceName,
        numericQty,
        finalUnitPrice,
        totalNominal,
        isMemberFree,
        activeMember?.id || null,
        pricing.memberUsedKg,
        paymentStatus,
        paymentMethod,
        paymentProofUrl,
        cleanNotes,
      ]
    );

    const memberQuota =
      activeMember && pricing.memberUsedKg > 0
        ? await applyMemberQuotaUsage(query, activeMember.id, pricing.memberUsedKg)
        : null;

    return res.status(201).json({
      success: true,
      message: 'Pesanan berhasil dibuat.',
      memberQuota,
      data: rows[0],
    });
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/orders/quick
 * Membuat pesanan kilat pelanggan.
 */
export async function createQuickOrder(req, res, next) {
  try {
    const {
      customerName,
      customerPhone = '-',
      service,
      qty = 1,
      paymentMethod = 'Cash (Tunai)',
    } = req.body;

    if (
      typeof customerName !== 'string' ||
      !customerName.trim() ||
      typeof service !== 'string' ||
      !service.trim()
    ) {
      return res.status(400).json({
        success: false,
        message: 'customerName dan service wajib diisi.',
      });
    }

    if (!ALLOWED_PAYMENT_METHODS.includes(paymentMethod)) {
      return res.status(400).json({
        success: false,
        message: 'Metode pembayaran tidak valid.',
      });
    }

    const numericQty = Number(qty);

    if (!Number.isFinite(numericQty) || numericQty <= 0) {
      return res.status(400).json({
        success: false,
        message: 'Qty harus berupa angka lebih dari 0.',
      });
    }

    const cleanPhone = String(customerPhone || '-').trim() || '-';
    const { serviceName, unitPrice } = parseServiceOption(service);
    const activeMember = await findActiveMemberByPhone(query, cleanPhone);
    const pricing = calculateMemberOrderPricing({
      serviceName,
      unitPrice,
      qty: numericQty,
      isActiveMember: Boolean(activeMember),
      remainingKg: activeMember?.remaining_kg || 0,
    });

    const effectivePaymentMethod = pricing.isMemberFree
      ? 'Cash (Tunai)'
      : paymentMethod;

    let paymentProofUrl = null;
    if (
      !pricing.isMemberFree &&
      effectivePaymentMethod === 'Transfer Bank' &&
      req.file
    ) {
      const ext =
        req.file.originalname?.split('.').pop()?.toLowerCase() || 'jpg';
      const filePath = `proofs/quick-${Date.now()}-${Math.random()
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

    const receiptCode = generateCode('ZRL', 4);
    const paymentStatus = pricing.isMemberFree ? 'Lunas' : 'Belum Lunas';

    const { rows } = await query(
      `INSERT INTO public.orders
        (
          receipt_code, source, customer_name, customer_phone,
          service_name, qty, unit_price, total_nominal,
          is_member_free, member_id, member_used_kg,
          status, payment_status, payment_method, payment_proof_url, order_date
        )
       VALUES (
          $1, 'quick', $2, $3, $4, $5, $6, $7,
          $8, $9, $10, 'Pending', $11, $12, $13, CURRENT_DATE
       )
       RETURNING *`,
      [
        receiptCode,
        customerName.trim(),
        cleanPhone,
        serviceName,
        numericQty,
        pricing.finalUnitPrice,
        pricing.totalNominal,
        pricing.isMemberFree,
        activeMember?.id || null,
        pricing.memberUsedKg,
        paymentStatus,
        effectivePaymentMethod,
        paymentProofUrl,
      ]
    );

    const memberQuota =
      activeMember && pricing.memberUsedKg > 0
        ? await applyMemberQuotaUsage(query, activeMember.id, pricing.memberUsedKg)
        : null;

    return res.status(201).json({
      success: true,
      message: 'Pesan kilat berhasil dibuat.',
      memberQuota,
      data: rows[0],
    });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/orders/track/:receiptCode
 * Melacak status cucian berdasarkan nomor resi.
 */
export async function trackOrder(req, res, next) {
  try {
    const { receiptCode } = req.params;

    if (!receiptCode?.trim()) {
      return res.status(400).json({
        success: false,
        message: 'Nomor resi wajib diisi.',
      });
    }

    const { rows } = await query(
      `SELECT
         receipt_code, service_name, qty, unit_price, total_nominal,
         is_member_free, status, payment_status, payment_method,
         payment_proof_url, notes, order_date, created_at, updated_at
       FROM public.orders
       WHERE UPPER(TRIM(receipt_code)) = UPPER(TRIM($1))
       LIMIT 1`,
      [receiptCode.trim()]
    );

    if (rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: `Nomor resi "${receiptCode.trim()}" tidak ditemukan.`,
      });
    }

    const row = rows[0];
    return res.json({
      success: true,
      data: {
        ...row,
        has_payment_proof: Boolean(row.payment_proof_url),
        payment_proof_url: undefined,
      },
    });
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/orders/track/:receiptCode/proof
 * Mengunggah bukti transfer susulan oleh pelanggan dari halaman lacak resi.
 */
export async function uploadOrderPaymentProof(req, res, next) {
  try {
    const { receiptCode } = req.params;

    if (!receiptCode?.trim()) {
      return res.status(400).json({
        success: false,
        message: 'Nomor resi wajib diisi.',
      });
    }

    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: 'File bukti transfer wajib dipilih.',
      });
    }

    const { rows: existingRows } = await query(
      `SELECT receipt_code, status, payment_status, is_member_free
       FROM public.orders
       WHERE UPPER(TRIM(receipt_code)) = UPPER(TRIM($1))
       LIMIT 1`,
      [receiptCode.trim()]
    );

    if (existingRows.length === 0) {
      return res.status(404).json({
        success: false,
        message: `Nomor resi "${receiptCode.trim()}" tidak ditemukan.`,
      });
    }

    const order = existingRows[0];

    if (order.status === 'Dibatalkan') {
      return res.status(400).json({
        success: false,
        message: 'Pesanan ini sudah dibatalkan.',
      });
    }

    if (order.is_member_free) {
      return res.status(400).json({
        success: false,
        message: 'Pesanan member reguler sudah bebas biaya (Rp 0).',
      });
    }

    if (order.payment_status === 'Lunas') {
      return res.status(400).json({
        success: false,
        message: 'Pesanan ini sudah berstatus Lunas.',
      });
    }

    const proofPath = await uploadProofBuffer(req.file);

    const { rows } = await query(
      `UPDATE public.orders
       SET payment_method = 'Transfer Bank',
           payment_proof_url = $1
       WHERE receipt_code = $2
       RETURNING receipt_code, status, payment_status, payment_method`,
      [proofPath, order.receipt_code]
    );

    return res.json({
      success: true,
      message: 'Bukti transfer susulan berhasil dikirim. Menunggu verifikasi kasir.',
      data: {
        ...rows[0],
        has_payment_proof: true,
      },
    });
  } catch (err) {
    next(err);
  }
}

// ==================== KASIR / INTERNAL ====================

/**
 * GET /api/cashier/orders
 * List order dengan filter, pencarian, dan pagination.
 */
export async function getAllOrders(req, res, next) {
  try {
    const { date, status, search } = req.query;

    const page = Number(req.query.page || 1);
    const limit = Number(req.query.limit || 10);

    if (
      !Number.isInteger(page) ||
      !Number.isInteger(limit) ||
      page < 1 ||
      limit < 1 ||
      limit > 100
    ) {
      return res.status(400).json({
        success: false,
        message: 'Page minimal 1 dan limit harus antara 1 sampai 100.',
      });
    }

    if (date && !isValidDate(date)) {
      return res.status(400).json({
        success: false,
        message: 'Format tanggal tidak valid. Gunakan YYYY-MM-DD.',
      });
    }

    if (status && !ALLOWED_STATUSES.includes(status)) {
      return res.status(400).json({
        success: false,
        message: 'Status pesanan tidak valid.',
      });
    }

    const conditions = [];
    const params = [];

    if (date) {
      params.push(date);
      conditions.push(`order_date = $${params.length}`);
    }

    if (status) {
      params.push(status);
      conditions.push(`status = $${params.length}`);
    }

    if (search?.trim()) {
      params.push(`%${search.trim()}%`);
      const searchParam = `$${params.length}`;

      conditions.push(`(
        receipt_code ILIKE ${searchParam}
        OR customer_name ILIKE ${searchParam}
        OR customer_phone ILIKE ${searchParam}
        OR service_name ILIKE ${searchParam}
      )`);
    }

    const whereClause = conditions.length
      ? `WHERE ${conditions.join(' AND ')}`
      : '';

    const { rows: countRows } = await query(
      `SELECT COUNT(*)::int AS total
       FROM public.orders
       ${whereClause}`,
      params
    );

    const total = countRows[0].total;
    const offset = (page - 1) * limit;
    const dataParams = [...params, limit, offset];

    const { rows } = await query(
      `SELECT *
       FROM public.orders
       ${whereClause}
       ORDER BY created_at DESC
       LIMIT $${params.length + 1}
       OFFSET $${params.length + 2}`,
      dataParams
    );

    const { rows: statsRows } = await query(
      `SELECT
         COUNT(*) FILTER (WHERE status NOT IN ('Selesai', 'Dibatalkan'))::int AS active_orders_count,
         COUNT(*) FILTER (WHERE status = 'Selesai')::int AS completed_orders_count
       FROM public.orders`
    );

    return res.json({
      success: true,
      data: rows,
      stats: {
        activeOrdersCount: statsRows[0]?.active_orders_count || 0,
        completedOrdersCount: statsRows[0]?.completed_orders_count || 0,
      },
      pagination: {
        currentPage: page,
        limit,
        totalData: total,
        totalPages: Math.ceil(total / limit),
        hasNextPage: page * limit < total,
        hasPreviousPage: page > 1,
      },
    });
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/cashier/orders/walkin
 * Input pesanan walk-in oleh kasir.
 *
 * Cash:
 * - Status pembayaran langsung Lunas.
 *
 * Transfer Bank:
 * - Wajib upload bukti transfer.
 * - Status awal Belum Lunas.
 * - Kasir melakukan verifikasi secara manual.
 */
export async function createWalkinOrder(req, res, next) {
  let uploadedProofPath = null;

  try {
    const {
      customerName,
      customerPhone = '-',
      service,
      qty,
      paymentMethod = 'Cash (Tunai)',
      orderDate,
      notes = null,
    } = req.body;

    const numericQty = Number(qty);

    if (
      typeof customerName !== 'string' ||
      !customerName.trim() ||
      typeof service !== 'string' ||
      !service.trim() ||
      !Number.isFinite(numericQty) ||
      numericQty <= 0
    ) {
      return res.status(400).json({
        success: false,
        message:
          'Nama pelanggan, layanan, dan qty (> 0) wajib diisi dengan benar.',
      });
    }

    if (!ALLOWED_PAYMENT_METHODS.includes(paymentMethod)) {
      return res.status(400).json({
        success: false,
        message: 'Metode pembayaran tidak valid.',
      });
    }

    if (orderDate && !isValidDate(orderDate)) {
      return res.status(400).json({
        success: false,
        message: 'Format tanggal tidak valid. Gunakan YYYY-MM-DD.',
      });
    }

    const { serviceName, unitPrice } = parseServiceOption(service);
    const activeMember = await findActiveMemberByPhone(query, customerPhone);
    const pricing = calculateMemberOrderPricing({
      serviceName,
      unitPrice,
      qty: numericQty,
      isActiveMember: Boolean(activeMember),
      remainingKg: activeMember?.remaining_kg || 0,
    });

    if (
      !pricing.isMemberFree &&
      paymentMethod === 'Transfer Bank' &&
      !req.file
    ) {
      return res.status(400).json({
        success: false,
        message: 'Bukti transfer wajib diunggah untuk Transfer Bank.',
      });
    }

    const receiptCode = generateCode('ZRL', 4);
    const finalDate = orderDate || new Date().toISOString().split('T')[0];

    if (!pricing.isMemberFree && paymentMethod === 'Transfer Bank') {
      uploadedProofPath = await uploadProofBuffer(req.file);
    }

    const paymentStatus = pricing.isMemberFree
      ? 'Lunas'
      : paymentMethod === 'Transfer Bank'
        ? 'Belum Lunas'
        : 'Lunas';

    const cleanNotes =
      typeof notes === 'string' && notes.trim() ? notes.trim() : null;

    const { rows } = await query(
      `INSERT INTO public.orders
        (
          receipt_code,
          source,
          customer_name,
          customer_phone,
          service_name,
          qty,
          unit_price,
          total_nominal,
          is_member_free,
          member_id,
          member_used_kg,
          status,
          payment_status,
          payment_method,
          payment_proof_url,
          order_date,
          notes
        )
       VALUES (
          $1,
          'offline',
          $2,
          $3,
          $4,
          $5,
          $6,
          $7,
          $8,
          $9,
          $10,
          'Sedang Proses',
          $11,
          $12,
          $13,
          $14,
          $15
       )
       RETURNING *`,
      [
        receiptCode,
        customerName.trim(),
        customerPhone?.trim() || '-',
        serviceName,
        numericQty,
        pricing.finalUnitPrice,
        pricing.totalNominal,
        pricing.isMemberFree,
        activeMember?.id || null,
        pricing.memberUsedKg,
        paymentStatus,
        paymentMethod,
        uploadedProofPath,
        finalDate,
        cleanNotes,
      ]
    );

    const memberQuota =
      activeMember && pricing.memberUsedKg > 0
        ? await applyMemberQuotaUsage(query, activeMember.id, pricing.memberUsedKg)
        : null;

    return res.status(201).json({
      success: true,
      message: 'Pesanan walk-in berhasil dibuat.',
      memberQuota,
      data: rows[0],
    });
  } catch (err) {
    if (uploadedProofPath) {
      try {
        await supabase.storage
          .from('payment-proofs')
          .remove([uploadedProofPath]);
      } catch (cleanupError) {
        console.error(
          '[Gagal membersihkan bukti transfer]',
          cleanupError.message
        );
      }
    }

    next(err);
  }
}

/**
 * PATCH /api/cashier/orders/:receiptCode
 * Update status cucian, timbangan berat (qty), dan pembayaran oleh kasir.
 */
export async function updateOrderByReceipt(req, res, next) {
  try {
    const { receiptCode } = req.params;
    const { status, paymentStatus, paymentMethod, qty } = req.body;

    if (!receiptCode?.trim()) {
      return res.status(400).json({
        success: false,
        message: 'Nomor resi wajib diisi.',
      });
    }

    if (status !== undefined && !ALLOWED_STATUSES.includes(status)) {
      return res.status(400).json({
        success: false,
        message: 'Status pesanan tidak valid.',
      });
    }

    if (
      paymentStatus !== undefined &&
      !ALLOWED_PAYMENT_STATUSES.includes(paymentStatus)
    ) {
      return res.status(400).json({
        success: false,
        message: 'Status pembayaran tidak valid.',
      });
    }

    if (
      paymentMethod !== undefined &&
      !ALLOWED_PAYMENT_METHODS.includes(paymentMethod)
    ) {
      return res.status(400).json({
        success: false,
        message: 'Metode pembayaran tidak valid.',
      });
    }

    const currentRes = await query(
      `SELECT unit_price, is_member_free, total_nominal, payment_status,
              notes, status, qty, service_name, member_id, member_used_kg::float8 AS member_used_kg
       FROM public.orders
       WHERE receipt_code = $1
       LIMIT 1`,
      [receiptCode.trim()]
    );

    if (currentRes.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Order tidak ditemukan.',
      });
    }

    const existing = currentRes.rows[0];
    const setClauses = [];
    const values = [];
    let priceAdjusted = false;
    let priceDifference = 0;
    let memberQuota = null;

    const isBeingCancelled =
      status === 'Dibatalkan' && existing.status !== 'Dibatalkan';

    // Kembalikan kuota member jika pesanan yang memakai kuota dibatalkan
    if (
      isBeingCancelled &&
      existing.member_id &&
      Number(existing.member_used_kg) > 0
    ) {
      memberQuota = await applyMemberQuotaUsage(
        query,
        existing.member_id,
        -Number(existing.member_used_kg)
      );
      values.push(0);
      setClauses.push(`member_used_kg = $${values.length}`);
    }

    if (qty !== undefined) {
      const numericQty = Number(qty);
      if (!Number.isFinite(numericQty) || numericQty <= 0) {
        return res.status(400).json({
          success: false,
          message: 'Berat/jumlah timbangan harus berupa angka lebih dari 0.',
        });
      }

      const prevTotal = Number(existing.total_nominal || 0);
      let nextTotal = existing.is_member_free
        ? 0
        : Math.round(numericQty * Number(existing.unit_price || 0));

      // Hitung ulang pemakaian kuota jika order Reguler milik member ditimbang ulang
      if (
        !isBeingCancelled &&
        existing.status !== 'Dibatalkan' &&
        existing.member_id &&
        String(existing.service_name || '').toLowerCase().includes('reguler')
      ) {
        const memRes = await query(
          `SELECT quota_kg::float8 AS quota_kg, used_kg::float8 AS used_kg
           FROM public.members WHERE id = $1 LIMIT 1`,
          [existing.member_id]
        );
        if (memRes.rows.length > 0) {
          const mem = memRes.rows[0];
          const availForOrder = Number(
            (
              Math.max(0, mem.quota_kg - mem.used_kg) +
              Number(existing.member_used_kg || 0)
            ).toFixed(2)
          );
          let basePrice = Number(existing.unit_price || 0);
          if (basePrice <= 0) {
            const svcRes = await query(
              `SELECT price FROM public.services WHERE LOWER(title) = LOWER($1) LIMIT 1`,
              [existing.service_name]
            );
            basePrice = Number(svcRes.rows[0]?.price || 8000);
          }

          const repriced = calculateMemberOrderPricing({
            serviceName: existing.service_name,
            unitPrice: basePrice,
            qty: numericQty,
            isActiveMember: availForOrder > 0,
            remainingKg: availForOrder,
          });

          const deltaKg = Number(
            (repriced.memberUsedKg - Number(existing.member_used_kg || 0)).toFixed(2)
          );
          if (deltaKg !== 0) {
            memberQuota = await applyMemberQuotaUsage(
              query,
              existing.member_id,
              deltaKg
            );
          }

          nextTotal = repriced.totalNominal;
          values.push(repriced.memberUsedKg);
          setClauses.push(`member_used_kg = $${values.length}`);
          values.push(repriced.isMemberFree);
          setClauses.push(`is_member_free = $${values.length}`);
          values.push(repriced.finalUnitPrice);
          setClauses.push(`unit_price = $${values.length}`);
        }
      }

      values.push(numericQty);
      setClauses.push(`qty = $${values.length}`);
      values.push(nextTotal);
      setClauses.push(`total_nominal = $${values.length}`);

      if (nextTotal !== prevTotal) {
        priceAdjusted = true;
        priceDifference = nextTotal - prevTotal;

        const diffText =
          priceDifference > 0
            ? `[Timbang ulang: total Rp ${prevTotal.toLocaleString('id-ID')} -> Rp ${nextTotal.toLocaleString('id-ID')}, kurang bayar Rp ${priceDifference.toLocaleString('id-ID')}]`
            : `[Timbang ulang: total Rp ${prevTotal.toLocaleString('id-ID')} -> Rp ${nextTotal.toLocaleString('id-ID')}, selisih lebih Rp ${Math.abs(priceDifference).toLocaleString('id-ID')}]`;

        const cleanedPrevNotes = String(existing.notes || '')
          .replace(/\[Timbang ulang:[^\]]+\]/g, '')
          .trim();
        const combinedNotes = cleanedPrevNotes
          ? `${cleanedPrevNotes} | ${diffText}`
          : diffText;

        values.push(combinedNotes);
        setClauses.push(`notes = $${values.length}`);

        if (
          priceDifference > 0 &&
          existing.payment_status === 'Lunas' &&
          paymentStatus === undefined
        ) {
          values.push('Belum Lunas');
          setClauses.push(`payment_status = $${values.length}`);
        }
      }
    }

    if (status !== undefined) {
      values.push(status);
      setClauses.push(`status = $${values.length}`);
    }

    if (paymentStatus !== undefined) {
      values.push(paymentStatus);
      setClauses.push(`payment_status = $${values.length}`);
    }

    if (paymentMethod !== undefined) {
      values.push(paymentMethod);
      setClauses.push(`payment_method = $${values.length}`);
    }

    if (setClauses.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Tidak ada field yang diperbarui.',
      });
    }

    values.push(receiptCode.trim());

    const { rows } = await query(
      `UPDATE public.orders
       SET ${setClauses.join(', ')}
       WHERE receipt_code = $${values.length}
       RETURNING *`,
      values
    );

    if (rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Order tidak ditemukan.',
      });
    }

    return res.json({
      success: true,
      message:
        priceAdjusted && priceDifference > 0
          ? `Timbangan diperbarui. Terdapat selisih kurang bayar Rp ${priceDifference.toLocaleString('id-ID')}.`
          : 'Order berhasil diperbarui.',
      priceAdjusted,
      priceDifference,
      memberQuota,
      data: rows[0],
    });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/cashier/orders/:receiptCode/proof
 * Mengambil bukti transfer melalui signed URL Supabase Storage.
 */
export async function getOrderPaymentProof(req, res, next) {
  try {
    const { receiptCode } = req.params;

    if (!receiptCode?.trim()) {
      return res.status(400).json({
        success: false,
        message: 'Nomor resi wajib diisi.',
      });
    }

    const { rows } = await query(
      `SELECT payment_proof_url
       FROM public.orders
       WHERE receipt_code = $1
       LIMIT 1`,
      [receiptCode.trim()]
    );

    if (rows.length === 0 || !rows[0].payment_proof_url) {
      return res.status(404).json({
        success: false,
        message: 'Order ini tidak memiliki bukti transfer.',
      });
    }

    const { data, error } = await req.supabase.storage
      .from('payment-proofs')
      .createSignedUrl(rows[0].payment_proof_url, 60);

    if (error) {
      return res.status(400).json({
        success: false,
        message:
          'Gagal membuka bukti transfer privat. Pastikan SUPABASE_SECRET_KEY sudah diisi di backend/.env.',
      });
    }

    return res.json({
      success: true,
      signedUrl: data.signedUrl,
    });
  } catch (err) {
    next(err);
  }
}