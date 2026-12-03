import { query } from '../config/db.js';

// ==================== BAGIAN ORANG 1 (PUBLIK) ====================

/**
 * GET /api/services
 * Mengambil seluruh daftar layanan laundry yang aktif via direct PostgreSQL.
 */
export async function getServices(_req, res, next) {
  try {
    const { rows } = await query(
      `SELECT id, title, description, category, unit, price, icon, color, is_member_included, sort_order, is_active, created_at
       FROM public.services
       WHERE is_active = TRUE
       ORDER BY sort_order ASC`
    );

    return res.json({
      success: true,
      data: rows,
    });
  } catch (err) {
    next(err);
  }
}

// ==================== BAGIAN ORANG 2 (CRUD KASIR) ====================

/**
 * POST /api/cashier/services
 * Menambah layanan baru oleh kasir (terautentikasi JWT).
 */
export async function createService(req, res, next) {
  try {
    const {
      id,
      title,
      description = '',
      category,
      unit,
      price,
      icon = '🧺',
      color = 'sky',
      isMemberIncluded = false,
      sortOrder = 99,
    } = req.body;

    if (!id?.trim() || !title?.trim() || !category?.trim() || !unit?.trim() || price == null) {
      return res.status(400).json({
        success: false,
        message: 'id, title, category, unit, dan price wajib diisi.',
      });
    }

    const { rows } = await query(
      `INSERT INTO public.services
        (id, title, description, category, unit, price, icon, color, is_member_included, sort_order, is_active)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, TRUE)
       RETURNING *`,
      [
        id.trim(),
        title.trim(),
        description,
        category.trim(),
        unit.trim(),
        Number(price),
        icon,
        color,
        Boolean(isMemberIncluded),
        Number(sortOrder),
      ]
    );

    return res.status(201).json({ success: true, data: rows[0] });
  } catch (err) {
    next(err);
  }
}

/**
 * PATCH /api/cashier/services/:id
 * Mengubah harga/detail layanan oleh kasir (terautentikasi JWT).
 */
export async function updateService(req, res, next) {
  try {
    const { id } = req.params;
    const allowed = [
      'title',
      'description',
      'category',
      'unit',
      'price',
      'icon',
      'color',
      'is_member_included',
      'sort_order',
      'is_active',
    ];

    const setClauses = [];
    const values = [];

    for (const key of allowed) {
      if (req.body[key] !== undefined) {
        values.push(req.body[key]);
        setClauses.push(`${key} = $${values.length}`);
      }
    }

    if (setClauses.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Tidak ada field layanan yang diperbarui.',
      });
    }

    values.push(id);
    const { rows } = await query(
      `UPDATE public.services
       SET ${setClauses.join(', ')}
       WHERE id = $${values.length}
       RETURNING *`,
      values
    );

    if (rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Layanan tidak ditemukan.' });
    }

    return res.json({ success: true, data: rows[0] });
  } catch (err) {
    next(err);
  }
}

/**
 * DELETE /api/cashier/services/:id
 * Menghapus layanan oleh kasir (terautentikasi JWT).
 */
export async function deleteService(req, res, next) {
  try {
    const { id } = req.params;
    const { rowCount } = await query(`DELETE FROM public.services WHERE id = $1`, [id]);

    if (rowCount === 0) {
      return res.status(404).json({ success: false, message: 'Layanan tidak ditemukan.' });
    }

    return res.json({ success: true, message: 'Layanan berhasil dihapus.' });
  } catch (err) {
    next(err);
  }
}
