import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { Pool } from 'pg';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const backendRoot = path.resolve(__dirname, '../..');

dotenv.config({ path: path.join(backendRoot, '.env.local') });
dotenv.config({ path: path.join(backendRoot, '.env') });

const databaseUrl = process.env.DATABASE_URL || '';

export const isDbConfigured = Boolean(
  databaseUrl && !databaseUrl.includes('[YOUR-DATABASE-PASSWORD]')
);

let pool = null;

if (isDbConfigured) {
  pool = new Pool({
    connectionString: databaseUrl,
    ssl: {
      rejectUnauthorized: false,
    },
    max: 10,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000,
  });

  pool.on('error', (err) => {
    console.error('[PostgreSQL Pool Error]', err.message);
  });
} else {
  console.warn(
    '[PostgreSQL] DATABASE_URL belum diisi password asli. Ganti [YOUR-DATABASE-PASSWORD] di backend/.env.'
  );
}

/**
 * Menjalankan query SQL langsung ke PostgreSQL Supabase.
 */
export async function query(text, params = []) {
  if (!pool) {
    const err = new Error(
      'Database belum dikonfigurasi. Ganti [YOUR-DATABASE-PASSWORD] pada DATABASE_URL di backend/.env.'
    );
    err.status = 503;
    throw err;
  }
  return pool.query(text, params);
}

export default pool;
