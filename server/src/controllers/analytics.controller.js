const mongoose = require('mongoose');
const BillingRecord = require('../models/BillingRecord');
const { detectAnomalies } = require('../services/anomaly');
const { evaluateWasteRecords } = require('../services/wasteRules');
const { buildDailySeries } = require('../services/series');

const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

function isBlank(value) {
  return value === undefined || value === null || String(value).trim() === '';
}

function usageQuantityValue(record) {
  const value = record.usageQuantity;
  if (value === undefined || value === null) return 0;
  return Number(value);
}

// One combined index-friendly date range for every query. The `to` day is
// included in full, so the upper bound is the start of the next UTC day and
// the match stays a plain range on the indexed `date` field.
function buildDateMatch(req) {
  const match = { user: new mongoose.Types.ObjectId(req.user.id) };
  const { from, to } = req.query || {};

  if (!from && !to) return match;

  const range = {};
  if (from) range.$gte = from;
  if (to) {
    range.$lt = new Date(to.getTime() + 86400000);
  }
  if (Object.keys(range).length) match.date = range;

  return match;
}

async function getSummary(req, res, next) {
  try {
    const match = buildDateMatch(req);

    const [totals] = await BillingRecord.aggregate([
      { $match: match },
      {
        $group: {
          _id: null,
          totalCost: { $sum: '$cost' },
          records: { $sum: 1 },
        },
      },
    ]);

    const byService = await BillingRecord.aggregate([
      { $match: match },
      {
        $group: {
          _id: '$service',
          totalCost: { $sum: '$cost' },
          recordCount: { $sum: 1 },
        },
      },
      { $sort: { totalCost: -1 } },
      {
        $project: {
          _id: 0,
          service: '$_id',
          totalCost: 1,
          recordCount: 1,
        },
      },
    ]);

    const byTeam = await BillingRecord.aggregate([
      { $match: match },
      {
        $group: {
          _id: {
            $cond: [
              {
                $eq: [
                  { $trim: { input: { $ifNull: ['$team', ''] } } },
                  '',
                ],
              },
              'untagged',
              '$team',
            ],
          },
          totalCost: { $sum: '$cost' },
        },
      },
      { $sort: { totalCost: -1 } },
      {
        $project: {
          _id: 0,
          team: '$_id',
          cost: '$totalCost',
        },
      },
    ]);

    const byDay = await BillingRecord.aggregate([
      { $match: match },
      {
        $group: {
          _id: {
            $dateToString: { format: '%Y-%m-%d', date: '$date' },
          },
          totalCost: { $sum: '$cost' },
        },
      },
      { $sort: { _id: 1 } },
      {
        $project: {
          _id: 0,
          date: '$_id',
          cost: '$totalCost',
        },
      },
    ]);

    return res.json({
      totalCost: round2(totals?.totalCost || 0),
      recordCount: totals?.records || 0,
      byService: byService.map((row) => ({
        ...row,
        totalCost: round2(row.totalCost),
      })),
      byTeam: byTeam.map((row) => ({
        ...row,
        cost: round2(row.cost),
      })),
      byDay: byDay.map((row) => ({
        ...row,
        cost: round2(row.cost),
      })),
    });
  } catch (err) {
    if (err.status && err.status < 500) {
      return res.status(err.status).json({
        error: { message: err.message, details: err.details || null },
      });
    }
    return next(err);
  }
}

async function getAnomalies(req, res, next) {
  try {
    const match = buildDateMatch(req);

    // One daily series per service, aggregated by UTC day and sorted ascending.
    // A $group stage may return days in arbitrary order, so we re-sort here
    // after projecting them into the { date: 'YYYY-MM-DD', cost } shape.
    const rows = await BillingRecord.aggregate([
      { $match: match },
      {
        $group: {
          _id: {
            service: '$service',
            day: { $dateToString: { format: '%Y-%m-%d', date: '$date' } },
          },
          cost: { $sum: '$cost' },
        },
      },
      {
        $project: {
          _id: 0,
          service: '$_id.service',
          date: '$_id.day',
          cost: { $round: ['$cost', 2] },
        },
      },
      { $sort: { service: 1, date: 1 } },
    ]);

    const byService = new Map();
    for (const row of rows) {
      if (!byService.has(row.service)) byService.set(row.service, []);
      byService.get(row.service).push(row);
    }

    const anomalies = [];
    for (const [service, serviceRows] of byService) {
      // Gap-fill missing days with 0 so the detector's previous-N-days
      // baseline lines up with calendar days, not just days with spend.
      const series = buildDailySeries(serviceRows);
      for (const anomaly of detectAnomalies(series)) {
        anomalies.push({ service, ...anomaly });
      }
    }

    anomalies.sort((a, b) => new Date(a.date) - new Date(b.date));

    return res.json({ anomalies });
  } catch (err) {
    if (err.status && err.status < 500) {
      return res.status(err.status).json({
        error: { message: err.message, details: err.details || null },
      });
    }
    return next(err);
  }
}

async function getWaste(req, res, next) {
  try {
    const match = buildDateMatch(req);
    const records = await BillingRecord.find(match).lean();

    const findings = [];
    let totalUntaggedSpend = 0;
    let totalZeroUsageSpend = 0;

    // Untagged spend is any cost with a missing or blank team or environment.
    const untaggedRecords = records.filter(
      (record) =>
        isBlank(record.team) || isBlank(record.environment),
    );
    totalUntaggedSpend = untaggedRecords.reduce(
      (sum, record) => sum + Number(record.cost || 0),
      0,
    );

    const totalCost = records.reduce(
      (sum, record) => sum + Number(record.cost || 0),
      0,
    );
    if (totalCost > 0 && totalUntaggedSpend > totalCost * 0.2) {
      findings.push({
        rule: 'untagged_spend',
        severity: 'medium',
        amount: round2(totalUntaggedSpend),
        message: `${((totalUntaggedSpend / totalCost) * 100).toFixed(1)}% of spend ($${round2(totalUntaggedSpend).toFixed(2)}) has no team or environment tag`,
      });
    }

    // Zero-usage spend: only services where EVERY record in range has zero
    // or missing usageQuantity. Group first, then pass just those services'
    // records to the helper so its per-record zero-usage bucket matches the
    // service-level rule.
    const byService = new Map();
    for (const record of records) {
      const service = isBlank(record.service) ? 'unknown' : record.service;
      if (!byService.has(service)) byService.set(service, []);
      byService.get(service).push(record);
    }

    for (const [service, serviceRecords] of byService) {
      const allZeroUsage = serviceRecords.every(
        (record) => usageQuantityValue(record) === 0,
      );
      if (!allZeroUsage) continue;

      const zeroUsage = evaluateWasteRecords(serviceRecords);
      const amount = round2(zeroUsage.zeroUsageSpend);
      if (amount < 5) continue;
      totalZeroUsageSpend += amount;
      findings.push({
        rule: 'zero_usage_spend',
        severity: 'low',
        service,
        amount,
        message: `${service} cost $${amount.toFixed(2)} with zero recorded usage`,
      });
    }

    return res.json({
      findings,
      totalUntaggedSpend: round2(totalUntaggedSpend),
      totalZeroUsageSpend: round2(totalZeroUsageSpend),
    });
  } catch (err) {
    if (err.status && err.status < 500) {
      return res.status(err.status).json({
        error: { message: err.message, details: err.details || null },
      });
    }
    return next(err);
  }
}

module.exports = { getSummary, getAnomalies, getWaste };
