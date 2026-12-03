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
  createService,
  deleteService,
  updateService,
} from '../controllers/serviceController.js';
import {
  deleteMemberById,
  getAllMembers,
  updateMemberById,
} from '../controllers/memberController.js';
import { requireCashierAuth } from '../middleware/authMiddleware.js';

const router = Router();

// Orang 2: Login kasir untuk mendapatkan JWT Bearer token
router.post('/login', loginCashier);

// Proteksi JWT kasir untuk seluruh endpoint internal di bawah ini
router.use(requireCashierAuth);

// cashierController.js (profil & rekap pendapatan)
router.get('/profile', getCashierProfile);
router.get('/summary', getCashierSummary);

// orderController.js (list semua order, walk-in, update status cucian & bayar, lihat bukti)
router.get('/orders', getAllOrders);
router.post('/orders/walkin', createWalkinOrder);
router.patch('/orders/:receiptCode', updateOrderByReceipt);
router.get('/orders/:receiptCode/proof', getOrderPaymentProof);

// CRUD layanan oleh kasir (serviceController.js)
router.post('/services', createService);
router.patch('/services/:id', updateService);
router.delete('/services/:id', deleteService);

// CRUD member oleh kasir (memberController.js)
router.get('/members', getAllMembers);
router.patch('/members/:id', updateMemberById);
router.delete('/members/:id', deleteMemberById);

export default router;
