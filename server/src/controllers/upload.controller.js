const Upload = require('../models/Upload');
const BillingRecord = require('../models/BillingRecord');
const { parseBillingCsv } = require('../services/csvParser');

// Parsing happens before anything is written, so a malformed file or missing
// headers rejects with 400 and leaves no Upload or BillingRecord behind.
async function uploadBillingCsv(req, res, next) {
  try {
    if (!req.file) {
      return res.status(400).json({
        error: {
          message: 'CSV file is required',
          details: null,
        },
      });
    }

    const { rows, rejectedCount, rowErrors } = parseBillingCsv(req.file.buffer);

    const upload = await Upload.create({
      user: req.user.id,
      filename: req.file.originalname,
      rowCount: rows.length,
      rejectedCount,
    });

    if (rows.length) {
      await BillingRecord.insertMany(
        rows.map((row) => ({
          ...row,
          user: req.user.id,
          upload: upload._id,
        })),
      );
    }

    return res.status(201).json({
      uploadId: upload._id,
      filename: req.file.originalname,
      rowCount: rows.length,
      rejectedCount,
      rowErrors,
    });
  } catch (err) {
    if (err.status && err.status < 500) {
      return res.status(err.status).json({
        error: {
          message: err.message,
          details: err.details || null,
        },
      });
    }
    return next(err);
  }
}

module.exports = { uploadBillingCsv };
