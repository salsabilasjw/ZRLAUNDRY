import { isDbConfigured, query } from '../config/db.js';
import { supabaseAdmin } from '../config/supabase.js';

export async function setCashierRole(userId, role = 'cashier', name = null) {
  if (!supabaseAdmin) {
    throw new Error('Supabase Admin belum dikonfigurasi.');
  }

  if (!['owner', 'cashier'].includes(role)) {
    throw new Error('Role harus owner atau cashier.');
  }

  const { data, error } =
    await supabaseAdmin.auth.admin.updateUserById(userId, {
      app_metadata: {
        role,
      },
    });

  if (error) {
    throw error;
  }

  if (isDbConfigured && data?.user) {
    const staffName =
      name?.trim() || data.user.email?.split('@')[0] || 'Staff ZR Laundry';
    await query(
      `INSERT INTO public.staff_profiles (id, name, email, role, is_active)
       VALUES ($1, $2, $3, $4, TRUE)
       ON CONFLICT (id) DO UPDATE
       SET name = EXCLUDED.name, role = EXCLUDED.role, is_active = TRUE`,
      [data.user.id, staffName, data.user.email, role]
    );
  }

  return data.user;
}
