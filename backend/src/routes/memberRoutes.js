import { Router } from 'express';
import {
  checkMemberStatus,
  getMemberProfile,
  loginMember,
  registerMember,
  resubscribeMember,
} from '../controllers/memberController.js';
import {
  loginRateLimiter,
  requireMemberAuth,
} from '../middleware/authMiddleware.js';
import { uploadPaymentProof } from '../middleware/uploadMiddleware.js';

// Route kasir ditangani melalui cashierRoutes.js
const router = Router();

// Publik: daftar, login, & cek status member
router.post('/', uploadPaymentProof.single('paymentProof'), registerMember);
router.post('/login', loginRateLimiter, loginMember);
router.get('/check', checkMemberStatus);

// Member terautentikasi: profil, riwayat & berlangganan ulang
router.get('/me', requireMemberAuth, getMemberProfile);
router.post(
  '/resubscribe',
  requireMemberAuth,
  uploadPaymentProof.single('paymentProof'),
  resubscribeMember
);

export default router;