const { detectAnomalies } = require('../src/services/anomaly');

describe('detectAnomalies', () => {
  it('returns results preserving ascending date order', () => {
    const series = [
      { date: '2026-11-01', value: 10 },
      { date: '2026-11-03', value: 14 },
      { date: '2026-11-02', value: 12 },
      { date: '2026-11-04', value: 13 },
    ];
    const result = detectAnomalies(series);
    expect(result.map((r) => r.date.getTime())).toEqual([
      new Date('2026-11-01').getTime(),
      new Date('2026-11-02').getTime(),
      new Date('2026-11-03').getTime(),
      new Date('2026-11-04').getTime(),
    ]);
  });

  it('flags an outlier beyond the threshold', () => {
    // With population std dev including the outlier, zScore = sqrt(n-1)
    // for n-1 identical points plus one outlier. Use windowSize 6 so
    // sqrt(5) ≈ 2.236 > 2.
    const series = [
      { date: '2026-11-01', value: 5 },
      { date: '2026-11-02', value: 5 },
      { date: '2026-11-03', value: 5 },
      { date: '2026-11-04', value: 5 },
      { date: '2026-11-05', value: 5 },
      { date: '2026-11-06', value: 50 },
    ];
    const result = detectAnomalies(series, { windowSize: 6 });
    expect(result[5].anomaly).toBe(true);
    expect(result[5].zScore).toBeGreaterThan(2);
    expect(result[0].anomaly).toBe(false);
  });

  it('handles identical values without division by zero', () => {
    const series = [
      { date: '2026-11-01', value: 7 },
      { date: '2026-11-02', value: 7 },
      { date: '2026-11-03', value: 7 },
    ];
    const result = detectAnomalies(series);
    expect(result.every((r) => r.stdDev === 0 && r.zScore === 0)).toBe(true);
  });

  it('throws when series is not an array', () => {
    expect(() => detectAnomalies(null)).toThrow(TypeError);
  });
});
