const { detectAnomalies } = require('../src/services/anomaly');

// Builds a daily series starting 2026-11-01
const makeSeries = (costs) =>
  costs.map((cost, i) => ({
    date: new Date(Date.UTC(2026, 10, 1 + i)).toISOString().slice(0, 10),
    cost,
  }));

describe('detectAnomalies', () => {
  test('flat series has no anomalies', () => {
    expect(detectAnomalies(makeSeries(Array(15).fill(10)))).toEqual([]);
  });

  test('a jump after a flat series is flagged (no divide-by-zero)', () => {
    const result = detectAnomalies(makeSeries([...Array(10).fill(10), 80]));
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ date: '2026-11-11', cost: 80, expected: 10, severity: 'high' });
  });

  test('moderate spike is medium severity', () => {
    const result = detectAnomalies(makeSeries([...Array(7).fill(10), 14]));
    expect(result).toHaveLength(1);
    expect(result[0].severity).toBe('medium'); // z = 4
  });

  test('small absolute jump is ignored (minAbsIncrease)', () => {
    expect(detectAnomalies(makeSeries([...Array(7).fill(0.1), 0.5]))).toEqual([]);
  });

  test('not enough history means no anomalies (minHistory)', () => {
    expect(detectAnomalies(makeSeries([10, 10, 10, 10, 80]))).toEqual([]);
  });

  test('a drop in cost is not flagged', () => {
    expect(detectAnomalies(makeSeries([...Array(10).fill(10), 1]))).toEqual([]);
  });

  test('baseline excludes the current day', () => {
    // If the spike were part of its own baseline, z would be at most sqrt(n-1) and be missed
    const result = detectAnomalies(makeSeries([...Array(7).fill(10), 40]));
    expect(result).toHaveLength(1);
    expect(result[0].zScore).toBeGreaterThanOrEqual(5);
  });

  test('unsorted input gives the same result', () => {
    const series = makeSeries([...Array(10).fill(10), 80]).reverse();
    expect(detectAnomalies(series)).toHaveLength(1);
  });

  test('options override defaults', () => {
    const series = makeSeries([...Array(10).fill(10), 80]);
    expect(detectAnomalies(series, { threshold: 100 })).toEqual([]);
  });

  test('empty series returns an empty array', () => {
    expect(detectAnomalies([])).toEqual([]);
  });

  test.each([
    ['non-array', 'nope'],
    ['missing cost', [{ date: '2026-11-01' }]],
    ['misspelled field (kost)', [{ date: '2026-11-01', kost: 10 }]],
    ['invalid date string', [{ date: 'not-a-date', cost: 10 }]],
    ['numeric date', [{ date: 5, cost: 10 }]],
    ['NaN cost', [{ date: '2026-11-01', cost: NaN }]],
  ])('throws TypeError for %s', (_name, input) => {
    expect(() => detectAnomalies(input)).toThrow(TypeError);
  });
});