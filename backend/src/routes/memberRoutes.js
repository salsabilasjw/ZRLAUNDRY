import { Router } from 'express';
import {
  checkMemberStatus,
  registerMember,
} from '../controllers/memberController.js';
import { uploadPaymentProof } from '../middleware/uploadMiddleware.js';

// Route kasir ditangani melalui cashierRoutes.js
const router = Router();

// Orang 1 (Publik): daftar & cek status member
router.post('/', uploadPaymentProof.single('paymentProof'), registerMember);
router.get('/check', checkMemberStatus);

export default router;