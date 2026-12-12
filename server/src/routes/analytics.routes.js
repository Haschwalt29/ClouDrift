const express = require('express');
const { z } = require('zod');
const { requireAuth } = require('../middleware/auth');
const { getSummary, getAnomalies, getWaste } = require('../controllers/analytics.controller');

const router = express.Router();

const dateQuerySchema = z
  .object({
    from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'from must be YYYY-MM-DD').optional(),
    to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'to must be YYYY-MM-DD').optional(),
  })
  .strict();

// Query params arrive as strings; validate them here and rewrite req.query
// with real Date objects (and the full `to` day applied in the controller)
// so the handlers can use plain Date ranges in their $match stages.
function validateDateQuery(schema) {
  return (req, res, next) => {
    const result = schema.safeParse(req.query);

    if (!result.success) {
      const details = result.error.issues.map((issue) => ({
        field: (issue.path || []).join('.') || 'query',
        message: issue.message,
      }));

      return res.status(400).json({
        error: {
          message: 'Validation failed',
          details,
        },
      });
    }

    const { from, to } = result.data;
    req.query = {
      from: from ? new Date(`${from}T00:00:00.000Z`) : undefined,
      to: to ? new Date(`${to}T00:00:00.000Z`) : undefined,
    };
    if (req.query.from && req.query.to && req.query.to < req.query.from) {
      return res.status(400).json({
        error: {
          message: 'Validation failed',
          details: [
            { field: 'to', message: 'to must be on or after from' },
          ],
        },
      });
    }

    return next();
  };
}

router.use(requireAuth);

router.get('/summary', validateDateQuery(dateQuerySchema), getSummary);
router.get('/anomalies', validateDateQuery(dateQuerySchema), getAnomalies);
router.get('/waste', validateDateQuery(dateQuerySchema), getWaste);

module.exports = router;
