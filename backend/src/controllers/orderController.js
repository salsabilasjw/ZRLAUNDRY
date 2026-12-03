import { query } from '../config/db.js';
import { supabase } from '../config/supabase.js';
import { generateCode, parseServiceOption } from '../utils/helpers.js';

async function uploadProofBuffer(file) {
  const ext = file.originalname?.split('.').pop()?.toLowerCase() || 'jpg';
  const filePath = `proofs/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;

  const { error } = await supabase.storage
    .from('payment-proofs')
    .upload(filePath, file.buffer, {
      contentType: file.mimetype,
      upsert: false,
    });

  if (error) throw error;
  return filePath;
}

// ==================== BAGIAN ORANG 1 (PUBLIK) ====================

/**
 * POST /api/orders
 * Membuat pesanan online pelanggan + upload bukti transfer ke Supabase Storage.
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

    if (!customerName?.trim() || !service?.trim()) {
      return res.status(400).json({
        success: false,
        message: 'customerName dan service wajib diisi.',
      });
    }

    if (paymentMethod === 'Transfer Bank' && !req.file) {
      return res.status(400).json({
        success: false,
        message: 'Bukti transfer wajib diunggah untuk metode Transfer Bank.',
      });
    }

    const { serviceName, unitPrice } = parseServiceOption(service);
    const numericQty = Number(qty) > 0 ? Number(qty) : 1;

    let isMemberFree = false;
    if (customerPhone && customerPhone !== '-' && serviceName.includes('Reguler')) {
      const { rows: memberRows } = await query(
        `SELECT member_code
         FROM public.members
         WHERE regexp_replace(phone, '[^0-9]', '', 'g') = regexp_replace($1, '[^0-9]', '', 'g')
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
    const totalNominal = isMemberFree ? 0 : Math.round(numericQty * unitPrice);
    const paymentStatus = isMemberFree ? 'Lunas' : 'Belum Lunas';

    const { rows } = await query(
      `INSERT INTO public.orders
        (receipt_code, source, customer_name, customer_phone, service_name, qty, unit_price, total_nominal, is_member_free, status, payment_status, payment_method, payment_proof_url, order_date, notes)
       VALUES ($1, 'online', $2, $3, $4, $5, $6, $7, $8, 'Pending', $9, $10, $11, CURRENT_DATE, $12)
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

    if (!customerName?.trim() || !service?.trim()) {
      return res.status(400).json({
        success: false,
        message: 'customerName dan service wajib diisi.',
      });
    }

    const { serviceName, unitPrice } = parseServiceOption(service);
    const numericQty = Number(qty) > 0 ? Number(qty) : 1;
    const receiptCode = generateCode('ZRL', 4);
    const totalNominal = Math.round(numericQty * unitPrice);

    const { rows } = await query(
      `INSERT INTO public.orders
        (receipt_code, source, customer_name, customer_phone, service_name, qty, unit_price, total_nominal, is_member_free, status, payment_status, payment_method, order_date)
       VALUES ($1, 'quick', $2, '-', $3, $4, $5, $6, FALSE, 'Pending', 'Belum Lunas', 'Cash (Tunai)', CURRENT_DATE)
       RETURNING *`,
      [receiptCode, customerName.trim(), serviceName, numericQty, unitPrice, totalNominal]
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
 * Melacak status cucian berdasarkan nomor resi via direct PostgreSQL.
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
      `SELECT receipt_code, service_name, qty, status, payment_status, order_date, created_at, updated_at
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
 * List semua order untuk dashboard kasir (terautentikasi JWT).
 */
export async function getAllOrders(req, res, next) {
  try {
    const { date, status } = req.query;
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

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const { rows } = await query(
      `SELECT * FROM public.orders ${whereClause} ORDER BY created_at DESC`,
      params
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
 * POST /api/cashier/orders/walkin
 * Input pesanan walk-in (offline) oleh kasir.
 */
export async function createWalkinOrder(req, res, next) {
  try {
    const {
      customerName,
      customerPhone = '-',
      service,
      qty,
      paymentMethod = 'Cash (Tunai)',
      orderDate,
    } = req.body;

    if (!customerName?.trim() || !service?.trim() || !qty || Number(qty) <= 0) {
      return res.status(400).json({
        success: false,
        message: 'customerName, service, dan qty (> 0) wajib diisi.',
      });
    }

    const { serviceName, unitPrice } = parseServiceOption(service);
    const numericQty = Number(qty);
    const totalNominal = Math.round(numericQty * unitPrice);
    const receiptCode = generateCode('ZRL', 4);
    const finalDate = orderDate || new Date().toISOString().split('T')[0];

    const { rows } = await query(
      `INSERT INTO public.orders
        (receipt_code, source, customer_name, customer_phone, service_name, qty, unit_price, total_nominal, is_member_free, status, payment_status, payment_method, order_date)
       VALUES ($1, 'offline', $2, $3, $4, $5, $6, $7, FALSE, 'Sedang Proses', 'Lunas', $8, $9)
       RETURNING *`,
      [
        receiptCode,
        customerName.trim(),
        customerPhone?.trim() || '-',
        serviceName,
        numericQty,
        unitPrice,
        totalNominal,
        paymentMethod,
        finalDate,
      ]
    );

    return res.status(201).json({ success: true, data: rows[0] });
  } catch (err) {
    next(err);
  }
}

/**
 * PATCH /api/cashier/orders/:receiptCode
 * Update status cucian, status bayar, dan metode bayar oleh kasir.
 */
export async function updateOrderByReceipt(req, res, next) {
  try {
    const { receiptCode } = req.params;
    const { status, paymentStatus, paymentMethod } = req.body;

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
    if (paymentMethod) {
      values.push(paymentMethod);
      setClauses.push(`payment_method = $${values.length}`);
    }

    if (setClauses.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Tidak ada field yang diperbarui.',
      });
    }

    values.push(receiptCode);
    const { rows } = await query(
      `UPDATE public.orders
       SET ${setClauses.join(', ')}
       WHERE receipt_code = $${values.length}
       RETURNING *`,
      values
    );

    if (rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Order tidak ditemukan.' });
    }

    return res.json({ success: true, data: rows[0] });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/cashier/orders/:receiptCode/proof
 * Mengambil path bukti dari PostgreSQL lalu membuat signed URL lewat Supabase Storage.
 */
export async function getOrderPaymentProof(req, res, next) {
  try {
    const { receiptCode } = req.params;
    const { rows } = await query(
      `SELECT payment_proof_url FROM public.orders WHERE receipt_code = $1 LIMIT 1`,
      [receiptCode]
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
    return res.json({ success: true, signedUrl: data.signedUrl });
  } catch (err) {
    next(err);
  }
}
