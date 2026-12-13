import { Router } from 'express';
import {
  createOrder,
  createQuickOrder,
  trackOrder,
  uploadOrderPaymentProof,
} from '../controllers/orderController.js';
import { uploadPaymentProof } from '../middleware/uploadMiddleware.js';

const router = Router();

// Publik: membuat pesanan dan upload bukti transfer
router.post(
  '/',
  uploadPaymentProof.single('paymentProof'),
  createOrder
);

// Membuat pesanan cepat (mendukung Cash & Transfer Bank)
router.post(
  '/quick',
  uploadPaymentProof.single('paymentProof'),
  createQuickOrder
);

// Melacak pesanan berdasarkan kode resi
router.get('/track/:receiptCode', trackOrder);

// Mengunggah bukti transfer susulan dari halaman lacak resi
router.post(
  '/track/:receiptCode/proof',
  uploadPaymentProof.single('paymentProof'),
  uploadOrderPaymentProof
);

export default router;