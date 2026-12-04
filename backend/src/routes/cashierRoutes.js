import { Router } from 'express';

import {
  getCashierProfile,
  getCashierSummary,
  loginCashier,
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

import { requireCashierAuth } from '../middleware/authMiddleware.js';
import { uploadPaymentProof } from '../middleware/uploadMiddleware.js';

const router = Router();

// Logging request kasir
router.use((req, res, next) => {
  console.log('[CASHIER ROUTE]', req.method, req.originalUrl);
  next();
});

// Login kasir
router.post('/login', loginCashier);

// Proteksi JWT kasir untuk seluruh endpoint internal
router.use(requireCashierAuth);

// Profil dan ringkasan dashboard
router.get('/profile', getCashierProfile);
router.get('/summary', getCashierSummary);

// Daftar pesanan
router.get('/orders', getAllOrders);

// Pesanan walk-in dengan upload bukti transfer
router.post(
  '/orders/walkin',
  uploadPaymentProof.single('paymentProof'),
  createWalkinOrder
);

// Update pesanan dan pembayaran
router.patch('/orders/:receiptCode', updateOrderByReceipt);

// Lihat bukti transfer pesanan
router.get('/orders/:receiptCode/proof', getOrderPaymentProof);

// CRUD layanan
router.get('/services', getServices);
router.post('/services', createService);
router.patch('/services/:id', updateService);
router.delete('/services/:id', deleteService);

// CRUD member
router.get('/members', getAllMembers);
router.get('/members/:id/proof', getMemberPaymentProof);
router.patch('/members/:id', updateMemberById);
router.delete('/members/:id', deleteMemberById);

export default router;