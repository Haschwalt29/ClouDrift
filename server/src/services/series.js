// Pure daily-series preparation with calendar gap filling.
// Input rows are aggregated billing rows shaped like { date, cost, ... } where
// date may be a Date, an ISO/'YYYY-MM-DD' string, or a timestamp, and cost may
// be a number or numeric string. Output is a complete day-by-day series of
// { date: 'YYYY-MM-DD', cost: number } spanning from the earliest to the
// latest day inclusive, with missing days filled as cost 0.

function toUtcDayKey(value) {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 10);
}

function parseDayKey(key) {
  const [year, month, day] = key.split('-').map(Number);
  return Date.UTC(year, month - 1, day);
}

function addUtcDays(time, days) {
  return time + days * 86400000;
}

function buildDailySeries(rows, options = {}) {
  const byDay = new Map();

  for (const row of Array.isArray(rows) ? rows : []) {
    if (!row || typeof row !== 'object') continue;

    const dayKey = toUtcDayKey(row.date);
    if (!dayKey) continue;

    const cost = Number(row.cost);
    if (!Number.isFinite(cost)) continue;

    byDay.set(dayKey, (byDay.get(dayKey) || 0) + cost);
  }

  const fromKey = options.from != null ? toUtcDayKey(options.from) : null;
  const toKey = options.to != null ? toUtcDayKey(options.to) : null;
  const knownDays = [...byDay.keys()].sort();

  const startKey = fromKey || knownDays[0] || null;
  const endKey = toKey || knownDays[knownDays.length - 1] || null;

  // No data and no explicit range: nothing to fill.
  if (!startKey || !endKey) return [];

  const start = parseDayKey(startKey);
  let end = parseDayKey(endKey);
  if (end < start) end = start;

  const series = [];
  for (let t = start; t <= end; t = addUtcDays(t, 1)) {
    const key = new Date(t).toISOString().slice(0, 10);
    series.push({ date: key, cost: Math.round((byDay.get(key) || 0) * 100) / 100 });
  }

  return series;
}

module.exports = { buildDailySeries };
