import { Router } from 'express';
import {
  getServices,
  createService,
  updateService,
  deleteService,
} from '../controllers/serviceController.js';
import { requireCashierAuth } from '../middleware/authMiddleware.js';

const router = Router();

// Orang 1 (Publik): read layanan
router.get('/', getServices);

// Orang 2 (Kasir): CRUD layanan dengan JWT
router.post('/', requireCashierAuth, createService);
router.patch('/:id', requireCashierAuth, updateService);
router.delete('/:id', requireCashierAuth, deleteService);

export default router;