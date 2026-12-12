// Rolling-window z-score anomaly detector for a single cost series.
// Series points are { date, value }; results preserve date order ascending.
function mean(values) {
  if (values.length === 0) return 0;
  let sum = 0;
  for (const v of values) sum += v;
  return sum / values.length;
}

// Population standard deviation; returns 0 when every value is identical.
function stdDev(values, avg) {
  if (values.length <= 1) return 0;
  let sq = 0;
  for (const v of values) {
    const d = v - avg;
    sq += d * d;
  }
  return Math.sqrt(sq / values.length);
}

function detectAnomalies(series, options = {}) {
  const windowSize = Math.max(1, options.windowSize || 5);
  const threshold = options.threshold || 2;

  if (!Array.isArray(series)) {
    throw new TypeError('series must be an array');
  }

  // Clone and sort by date ascending so results preserve one-series date order.
  const sorted = series
    .map((point) => ({ date: new Date(point.date), value: Number(point.value) }))
    .sort((a, b) => a.date - b.date);

  return sorted.map((point, index) => {
    const start = Math.max(0, index - windowSize + 1);
    const window = sorted.slice(start, index + 1).map((p) => p.value);
    const avg = mean(window);
    const deviation = stdDev(window, avg);
    const zScore = deviation === 0 ? 0 : (point.value - avg) / deviation;

    return {
      date: point.date,
      value: point.value,
      mean: avg,
      stdDev: deviation,
      zScore,
      anomaly: Math.abs(zScore) > threshold,
    };
  });
}

module.exports = { detectAnomalies };
