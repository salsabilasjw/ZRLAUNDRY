import { supabaseAdmin } from '../config/supabase.js';

export async function setCashierRole(userId) {
  if (!supabaseAdmin) {
    throw new Error('Supabase Admin belum dikonfigurasi.');
  }

  const { data, error } =
    await supabaseAdmin.auth.admin.updateUserById(userId, {
      app_metadata: {
        role: 'cashier',
      },
    });

  if (error) {
    throw error;
  }

  return data.user;
}