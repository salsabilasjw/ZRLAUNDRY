import { Router } from 'express';
import {
  createOrder,
  createQuickOrder,
  trackOrder,
} from '../controllers/orderController.js';
import { uploadPaymentProof } from '../middleware/uploadMiddleware.js';

const router = Router();

// Orang 1 (Publik): membuat pesanan dan upload bukti transfer
router.post(
  '/',
  uploadPaymentProof.single('paymentProof'),
  createOrder
);

// Membuat pesanan cepat
router.post('/quick', createQuickOrder);

// Melacak pesanan berdasarkan kode resi
router.get('/track/:receiptCode', trackOrder);

export default router;