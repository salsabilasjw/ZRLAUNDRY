import { Router } from 'express';
import { getServices } from '../controllers/serviceController.js';

const router = Router();

// Orang 1 (Publik): read layanan
router.get('/', getServices);

export default router;
