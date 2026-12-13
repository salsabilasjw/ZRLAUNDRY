import { query } from '../config/db.js';

/**
 * POST /api/feedback
 * Publik: mengirim kritik, saran, atau ulasan (bisa menggunakan nama Anonim).
 */
export async function submitFeedback(req, res, next) {
  try {
    const { senderName, rating = 5, message } = req.body;

    const cleanMessage = String(message || '').trim();
    if (cleanMessage.length < 3) {
      return res.status(400).json({
        success: false,
        message: 'Kritik atau saran minimal 3 karakter.',
      });
    }

    if (cleanMessage.length > 1000) {
      return res.status(400).json({
        success: false,
        message: 'Kritik atau saran maksimal 1000 karakter.',
      });
    }

    const parsedRating = Number(rating);
    const finalRating =
      Number.isInteger(parsedRating) && parsedRating >= 1 && parsedRating <= 5
        ? parsedRating
        : 5;

    const finalSender = String(senderName || '').trim() || 'Anonim';

    const { rows } = await query(
      `INSERT INTO public.feedbacks (sender_name, rating, message)
       VALUES ($1, $2, $3)
       RETURNING id, sender_name, rating, message, is_read, created_at`,
      [finalSender.slice(0, 60), finalRating, cleanMessage]
    );

    return res.status(201).json({
      success: true,
      message: 'Terima kasih! Kritik & saran Anda sudah terkirim ke Owner.',
      data: rows[0],
    });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/cashier/feedbacks
 * Khusus Owner: melihat semua kritik & saran dari pelanggan.
 */
export async function getAllFeedbacks(_req, res, next) {
  try {
    const { rows } = await query(
      `SELECT id, sender_name, rating, message, is_read, created_at
       FROM public.feedbacks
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
 * PATCH /api/cashier/feedbacks/:id
 * Khusus Owner: menandai kritik/saran sudah dibaca.
 */
export async function markFeedbackRead(req, res, next) {
  try {
    const { id } = req.params;
    const { isRead = true } = req.body || {};

    const { rows } = await query(
      `UPDATE public.feedbacks
       SET is_read = $1
       WHERE id = $2
       RETURNING id, sender_name, rating, message, is_read, created_at`,
      [Boolean(isRead), id]
    );

    if (rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Data kritik/saran tidak ditemukan.',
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

/**
 * DELETE /api/cashier/feedbacks/:id
 * Khusus Owner: menghapus kritik/saran.
 */
export async function deleteFeedback(req, res, next) {
  try {
    const { id } = req.params;

    const { rowCount } = await query(
      `DELETE FROM public.feedbacks WHERE id = $1`,
      [id]
    );

    if (rowCount === 0) {
      return res.status(404).json({
        success: false,
        message: 'Data kritik/saran tidak ditemukan.',
      });
    }

    return res.json({
      success: true,
      message: 'Kritik/saran berhasil dihapus.',
    });
  } catch (err) {
    next(err);
  }
}
