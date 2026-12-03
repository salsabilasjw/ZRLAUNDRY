import { Router } from 'express';
import {
  createOrder,
  createQuickOrder,
  trackOrder,
} from '../controllers/orderController.js';
import { uploadPaymentProof } from '../middleware/uploadMiddleware.js';

const router = Router();

// Orang 1 (Publik): create order + upload bukti transfer & tracking resi
router.post('/', uploadPaymentProof.single('paymentProof'), createOrder);
router.post('/quick', createQuickOrder);
router.get('/track/:receiptCode', trackOrder);

export default router;
