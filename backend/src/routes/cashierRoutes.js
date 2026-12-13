import { Router } from 'express';

import {
  createStaffAccount,
  getCashierProfile,
  getCashierSummary,
  getStaffList,
  loginCashier,
  updateStaffProfile,
} from '../controllers/cashierController.js';

import {
  createWalkinOrder,
  getAllOrders,
  getOrderPaymentProof,
  updateOrderByReceipt,
} from '../controllers/orderController.js';

import {
  getServices,
  createService,
  deleteService,
  updateService,
} from '../controllers/serviceController.js';

import {
  deleteMemberById,
  getAllMembers,
  getMemberPaymentProof,
  updateMemberById,
} from '../controllers/memberController.js';

import {
  deleteFeedback,
  getAllFeedbacks,
  markFeedbackRead,
} from '../controllers/feedbackController.js';

import {
  loginRateLimiter,
  requireAdminOrOwner,
  requireCashierAuth,
  requireOwnerRole,
} from '../middleware/authMiddleware.js';
import { uploadPaymentProof } from '../middleware/uploadMiddleware.js';

const router = Router();

// Logging request kasir
router.use((req, _res, next) => {
  console.log('[CASHIER ROUTE]', req.method, req.originalUrl);
  next();
});

// Login kasir / owner / admin (dilindungi rate limiter)
router.post('/login', loginRateLimiter, loginCashier);

// Proteksi JWT untuk seluruh endpoint internal
router.use(requireCashierAuth);

// Profil staff yang sedang login (owner / admin / cashier)
router.get('/profile', getCashierProfile);

// Ringkasan omzet & statistik keuangan (khusus Owner & Admin)
router.get('/summary', requireAdminOrOwner, getCashierSummary);

// Kelola akun Owner, Admin & Kasir (khusus Owner)
router.get('/staff', requireOwnerRole, getStaffList);
router.post('/staff', requireOwnerRole, createStaffAccount);
router.patch('/staff/:id', requireOwnerRole, updateStaffProfile);

// Kritik & saran pelanggan (khusus Owner)
router.get('/feedbacks', requireOwnerRole, getAllFeedbacks);
router.patch('/feedbacks/:id', requireOwnerRole, markFeedbackRead);
router.delete('/feedbacks/:id', requireOwnerRole, deleteFeedback);

// Daftar pesanan (owner, admin, cashier)
router.get('/orders', getAllOrders);

// Pesanan walk-in dengan upload bukti transfer (owner, admin, cashier)
router.post(
  '/orders/walkin',
  uploadPaymentProof.single('paymentProof'),
  createWalkinOrder
);

// Update pesanan, timbangan berat (qty), dan pembayaran (owner, admin, cashier)
router.patch('/orders/:receiptCode', updateOrderByReceipt);

// Lihat bukti transfer pesanan (owner, admin, cashier)
router.get('/orders/:receiptCode/proof', getOrderPaymentProof);

// Layanan: baca untuk semua staff, CRUD khusus Owner & Admin
router.get('/services', getServices);
router.post('/services', requireAdminOrOwner, createService);
router.patch('/services/:id', requireAdminOrOwner, updateService);
router.delete('/services/:id', requireAdminOrOwner, deleteService);

// Member: lihat & verifikasi pembayaran untuk semua staff, hapus khusus Owner & Admin
router.get('/members', getAllMembers);
router.get('/members/:id/proof', getMemberPaymentProof);
router.patch('/members/:id', updateMemberById);
router.delete('/members/:id', requireAdminOrOwner, deleteMemberById);

export default router;
