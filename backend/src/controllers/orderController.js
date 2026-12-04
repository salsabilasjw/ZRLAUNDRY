import { query } from '../config/db.js';
import { supabase } from '../config/supabase.js';
import { generateCode, parseServiceOption } from '../utils/helpers.js';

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
];

const ALLOWED_PAYMENT_STATUSES = [
  'Lunas',
  'Belum Lunas',
];

const ALLOWED_PAYMENT_METHODS = [
  'Cash (Tunai)',
  'Transfer Bank',
];

// ==================== BAGIAN ORANG 1 (PUBLIK) ====================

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

    if (paymentMethod === 'Transfer Bank' && !req.file) {
      return res.status(400).json({
        success: false,
        message: 'Bukti transfer wajib diunggah untuk metode Transfer Bank.',
      });
    }

    const { serviceName, unitPrice } = parseServiceOption(service);

    let isMemberFree = false;

    if (
      customerPhone &&
      customerPhone !== '-' &&
      serviceName.includes('Reguler')
    ) {
      const { rows: memberRows } = await query(
        `SELECT member_code
         FROM public.members
         WHERE regexp_replace(phone, '[^0-9]', '', 'g') =
               regexp_replace($1, '[^0-9]', '', 'g')
           AND status = 'active'
           AND expires_at >= CURRENT_DATE
         ORDER BY expires_at DESC
         LIMIT 1`,
        [customerPhone.trim()]
      );

      if (memberRows.length > 0) {
        isMemberFree = true;
      }
    }

    let paymentProofUrl = null;

    if (paymentMethod === 'Transfer Bank' && req.file) {
      paymentProofUrl = await uploadProofBuffer(req.file);
    }

    const receiptCode = generateCode('ZRL', 4);
    const finalUnitPrice = isMemberFree ? 0 : unitPrice;
    const totalNominal = isMemberFree
      ? 0
      : Math.round(numericQty * unitPrice);

    const paymentStatus = isMemberFree ? 'Lunas' : 'Belum Lunas';

    const { rows } = await query(
      `INSERT INTO public.orders
        (
          receipt_code, source, customer_name, customer_phone,
          service_name, qty, unit_price, total_nominal,
          is_member_free, status, payment_status,
          payment_method, payment_proof_url, order_date, notes
        )
       VALUES (
          $1, 'online', $2, $3, $4, $5, $6, $7,
          $8, 'Pending', $9, $10, $11, CURRENT_DATE, $12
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
        paymentStatus,
        paymentMethod,
        paymentProofUrl,
        notes,
      ]
    );

    return res.status(201).json({
      success: true,
      message: 'Pesanan berhasil dibuat.',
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
    const { customerName, service, qty = 1 } = req.body;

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

    const numericQty = Number(qty);

    if (!Number.isFinite(numericQty) || numericQty <= 0) {
      return res.status(400).json({
        success: false,
        message: 'Qty harus berupa angka lebih dari 0.',
      });
    }

    const { serviceName, unitPrice } = parseServiceOption(service);

    const receiptCode = generateCode('ZRL', 4);
    const totalNominal = Math.round(numericQty * unitPrice);

    const { rows } = await query(
      `INSERT INTO public.orders
        (
          receipt_code, source, customer_name, customer_phone,
          service_name, qty, unit_price, total_nominal,
          is_member_free, status, payment_status,
          payment_method, order_date
        )
       VALUES (
          $1, 'quick', $2, '-', $3, $4, $5, $6,
          FALSE, 'Pending', 'Belum Lunas', 'Cash (Tunai)', CURRENT_DATE
       )
       RETURNING *`,
      [
        receiptCode,
        customerName.trim(),
        serviceName,
        numericQty,
        unitPrice,
        totalNominal,
      ]
    );

    return res.status(201).json({
      success: true,
      message: 'Pesan kilat berhasil dibuat.',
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
         receipt_code, service_name, qty, status,
         payment_status, order_date, created_at, updated_at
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

    return res.json({
      success: true,
      data: rows[0],
    });
  } catch (err) {
    next(err);
  }
}

// ==================== BAGIAN ORANG 2 (KASIR / INTERNAL) ====================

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

    return res.json({
      success: true,
      data: rows,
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

    if (paymentMethod === 'Transfer Bank' && !req.file) {
      return res.status(400).json({
        success: false,
        message: 'Bukti transfer wajib diunggah untuk Transfer Bank.',
      });
    }

    const { serviceName, unitPrice } = parseServiceOption(service);

    const totalNominal = Math.round(numericQty * unitPrice);
    const receiptCode = generateCode('ZRL', 4);
    const finalDate = orderDate || new Date().toISOString().split('T')[0];

    if (paymentMethod === 'Transfer Bank') {
      uploadedProofPath = await uploadProofBuffer(req.file);
    }

    const paymentStatus =
      paymentMethod === 'Transfer Bank'
        ? 'Belum Lunas'
        : 'Lunas';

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
          status,
          payment_status,
          payment_method,
          payment_proof_url,
          order_date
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
          FALSE,
          'Sedang Proses',
          $8,
          $9,
          $10,
          $11
       )
       RETURNING *`,
      [
        receiptCode,
        customerName.trim(),
        customerPhone?.trim() || '-',
        serviceName,
        numericQty,
        unitPrice,
        totalNominal,
        paymentStatus,
        paymentMethod,
        uploadedProofPath,
        finalDate,
      ]
    );

    return res.status(201).json({
      success: true,
      message: 'Pesanan walk-in berhasil dibuat.',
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
 * Update status cucian dan pembayaran oleh kasir.
 */
export async function updateOrderByReceipt(req, res, next) {
  try {
    const { receiptCode } = req.params;
    const { status, paymentStatus, paymentMethod } = req.body;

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

    const setClauses = [];
    const values = [];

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
      message: 'Order berhasil diperbarui.',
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

    if (error) throw error;

    return res.json({
      success: true,
      signedUrl: data.signedUrl,
    });
  } catch (err) {
    next(err);
  }
}