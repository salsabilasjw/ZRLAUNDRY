import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { createClient } from '@supabase/supabase-js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const backendRoot = path.resolve(__dirname, '../..');

dotenv.config({ path: path.join(backendRoot, '.env.local') });
dotenv.config({ path: path.join(backendRoot, '.env') });

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey =
  process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseKey) {
  console.warn(
    '[Supabase] SUPABASE_URL atau SUPABASE_PUBLISHABLE_KEY belum diset di backend/.env.local'
  );
}

/**
 * Client Supabase publik (role anon).
 */
export const supabase = createClient(supabaseUrl || '', supabaseKey || '');

/**
 * Client Supabase per-request dengan JWT session kasir (role authenticated).
 */
export function createUserSupabaseClient(accessToken) {
  return createClient(supabaseUrl || '', supabaseKey || '', {
    global: {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  });
}
