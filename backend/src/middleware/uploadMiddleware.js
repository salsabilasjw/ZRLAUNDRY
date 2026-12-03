import multer from 'multer';

// Orang 1: Middleware upload bukti transfer pelanggan (JPG/PNG/PDF, max 2MB)
const ALLOWED_MIME_TYPES = [
  'image/jpeg',
  'image/jpg',
  'image/png',
  'application/pdf',
];

export const uploadPaymentProof = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 2 * 1024 * 1024,
  },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIME_TYPES.includes(file.mimetype)) {
      return cb(
        new Error('Format file tidak valid! Harap unggah JPG, PNG, atau PDF.')
      );
    }
    cb(null, true);
  },
});
