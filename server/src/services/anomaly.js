// Per-service cost anomaly detector.
// A day is an anomaly if its cost is far above the average of the PREVIOUS days.

const DEFAULTS = { window: 7, threshold: 3, minHistory: 5, minAbsIncrease: 1 };

const round2 = (n) => Math.round(n * 100) / 100;
const toTime = (d) => (d instanceof Date ? d.getTime() : Date.parse(d));

function validateSeries(series) {
  if (!Array.isArray(series)) throw new TypeError('series must be an array');
  for (const p of series) {
    if (typeof p !== 'object' || p === null) {
      throw new TypeError('each point must be an object');
    }
    if (typeof p.date !== 'string' && !(p.date instanceof Date)) {
      throw new TypeError('each point must have a valid date');
    }
    if (Number.isNaN(toTime(p.date))) {
      throw new TypeError('each point must have a valid date');
    }
    if (typeof p.cost !== 'number' || !Number.isFinite(p.cost)) {
      throw new TypeError('each point must have a finite numeric cost');
    }
  }
}

function mean(values) {
  return values.reduce((sum, v) => sum + v, 0) / values.length;
}

// Population standard deviation
function stdDev(values, avg) {
  const variance = values.reduce((sum, v) => sum + (v - avg) ** 2, 0) / values.length;
  return Math.sqrt(variance);
}

function detectAnomalies(series, options = {}) {
  validateSeries(series);
  const { window, threshold, minHistory, minAbsIncrease } = { ...DEFAULTS, ...options };

  const sorted = [...series].sort((a, b) => toTime(a.date) - toTime(b.date));
  const anomalies = [];

  sorted.forEach((point, i) => {
    // Baseline = up to `window` days BEFORE this day (never including it)
    const history = sorted.slice(Math.max(0, i - window), i).map((p) => p.cost);
    if (history.length < minHistory) return;

    const avg = mean(history);
    const sd = stdDev(history, avg);

    // Floor on the divisor: a perfectly flat history (sd = 0) would otherwise
    // divide by zero, or hide a spike by forcing z to 0.
    const z = (point.cost - avg) / Math.max(sd, 0.1 * avg, 0.01);

    // Upward spikes only, and ignore tiny absolute changes
    if (z >= threshold && point.cost - avg >= minAbsIncrease) {
      anomalies.push({
        date: point.date,
        cost: point.cost,
        expected: round2(avg),
        zScore: round2(z),
        severity: z >= 5 ? 'high' : 'medium',
      });
    }
  });

  return anomalies;
}

module.exports = { detectAnomalies };