import express from 'express';
import cors from 'cors';
import { isDbConfigured, query } from './config/db.js';
import serviceRoutes from './routes/serviceRoutes.js';
import orderRoutes from './routes/orderRoutes.js';
import memberRoutes from './routes/memberRoutes.js';
import chatRoutes from './routes/chatRoutes.js';
import feedbackRoutes from './routes/feedbackRoutes.js';
import cashierRoutes from './routes/cashierRoutes.js';

const app = express();

const allowedOrigins = [
  ...(process.env.FRONTEND_URL || 'http://localhost:5173')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean),
  process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : null,
  process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
    : null,
].filter(Boolean);

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(new Error(`Origin ${origin} tidak diizinkan oleh CORS.`));
    },
    credentials: true,
  })
);
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true }));

app.get('/api/health', async (_req, res) => {
  let dbStatus = isDbConfigured ? 'connected' : 'needs_password_in_env';
  if (isDbConfigured) {
    try {
      await query('SELECT 1');
    } catch (err) {
      dbStatus = 'error';
    }
  }

  res.json({
    success: true,
    service: 'ZR Laundry Backend API',
    database: dbStatus,
    timestamp: new Date().toISOString(),
  });
});

// Portal Pelanggan (Publik)
app.use('/api/services', serviceRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/members', memberRoutes);
app.use('/api/chat', chatRoutes);
app.use('/api/feedback', feedbackRoutes);

// Portal Kasir & Operasional (Internal)
app.use('/api/cashier', cashierRoutes);

app.use((_req, res) => {
  res.status(404).json({
    success: false,
    message: 'Endpoint tidak ditemukan.',
  });
});

app.use((err, _req, res, _next) => {
  console.error('[Backend Error]', err);
  const status = err.code === 'LIMIT_FILE_SIZE' ? 400 : err.status || 500;
  const message =
    err.code === 'LIMIT_FILE_SIZE'
      ? 'Ukuran file terlalu besar! Maksimal 2MB.'
      : err.message || 'Terjadi kesalahan pada server.';

  res.status(status).json({
    success: false,
    message,
  });
});

export default app;
