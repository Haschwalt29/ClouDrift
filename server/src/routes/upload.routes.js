const express = require('express');
const multer = require('multer');
const { requireAuth } = require('../middleware/auth');
const { uploadBillingCsv } = require('../controllers/upload.controller');

const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024;
const CSV_MIME_TYPES = new Set([
  'text/csv',
  'application/csv',
  'application/octet-stream',
  'text/plain',
  'application/vnd.ms-excel',
]);

function isCsvFile(req, file, cb) {
  const hasCsvExtension = /\.csv$/i.test(file.originalname || '');
  if (!hasCsvExtension || !CSV_MIME_TYPES.has(file.mimetype)) {
    return cb(new Error('Only CSV files are allowed'));
  }
  return cb(null, true);
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_SIZE_BYTES },
  fileFilter: isCsvFile,
});

const router = express.Router();

// Multer errors from .single() (oversize file, wrong field, non-CSV file)
// arrive via next(err); respond here in the standard error shape instead of
// falling through to the 500 handler registered in app.js.
function handleUpload(req, res, next) {
  upload.single('file')(req, res, (err) => {
    if (!err) {
      return uploadBillingCsv(req, res, next);
    }

    const isMulterError = err.name === 'MulterError';
    const message = isMulterError
      ? err.code === 'LIMIT_FILE_SIZE'
        ? 'File too large'
        : err.message
      : err.message;

    return res.status(400).json({
      error: {
        message,
        details: null,
      },
    });
  });
}

router.post('/', requireAuth, handleUpload);

module.exports = router;
