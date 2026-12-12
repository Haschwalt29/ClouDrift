const { buildDailySeries } = require('../src/services/series');

describe('buildDailySeries', () => {
  it('returns [] for empty input with no range', () => {
    expect(buildDailySeries([])).toEqual([]);
    expect(buildDailySeries(null)).toEqual([]);
  });

  it('fills calendar gaps with 0 between the earliest and latest days', () => {
    const series = buildDailySeries([
      { date: '2026-11-01', cost: 10 },
      { date: '2026-11-04', cost: 40 },
    ]);

    expect(series).toEqual([
      { date: '2026-11-01', cost: 10 },
      { date: '2026-11-02', cost: 0 },
      { date: '2026-11-03', cost: 0 },
      { date: '2026-11-04', cost: 40 },
    ]);
  });

  it('sums multiple rows that fall on the same UTC day', () => {
    const series = buildDailySeries([
      { date: new Date(Date.UTC(2026, 10, 1, 1)), cost: 10 },
      { date: new Date(Date.UTC(2026, 10, 1, 23)), cost: 2.5 },
    ]);

    expect(series).toEqual([{ date: '2026-11-01', cost: 12.5 }]);
  });

  it('returns a single point for a single-day series', () => {
    expect(buildDailySeries([{ date: '2026-11-05', cost: 7 }])).toEqual([
      { date: '2026-11-05', cost: 7 },
    ]);
  });

  it('sorts unsorted input and fills gaps in order', () => {
    const series = buildDailySeries([
      { date: '2026-11-03', cost: 30 },
      { date: '2026-11-01', cost: 10 },
    ]);

    expect(series.map((p) => p.date)).toEqual([
      '2026-11-01',
      '2026-11-02',
      '2026-11-03',
    ]);
  });

  it('rounds daily costs to cents', () => {
    const series = buildDailySeries([
      { date: '2026-11-01', cost: 1.005 },
      { date: '2026-11-01', cost: 2.005 },
    ]);

    expect(series).toEqual([{ date: '2026-11-01', cost: 3.01 }]);
  });

  it('skips rows with an invalid date or non-finite cost', () => {
    const series = buildDailySeries([
      { date: 'not-a-date', cost: 10 },
      { date: '2026-11-01', cost: NaN },
      { date: '2026-11-02', cost: 5 },
      null,
    ]);

    expect(series).toEqual([{ date: '2026-11-02', cost: 5 }]);
  });

  it('honours an explicit from/to range beyond the data', () => {
    const series = buildDailySeries([{ date: '2026-11-02', cost: 20 }], {
      from: '2026-11-01',
      to: '2026-11-03',
    });

    expect(series).toEqual([
      { date: '2026-11-01', cost: 0 },
      { date: '2026-11-02', cost: 20 },
      { date: '2026-11-03', cost: 0 },
    ]);
  });

  it('uses the data range when only one bound is given', () => {
    const series = buildDailySeries(
      [
        { date: '2026-11-02', cost: 20 },
        { date: '2026-11-03', cost: 30 },
      ],
      { from: '2026-11-01' },
    );

    expect(series).toEqual([
      { date: '2026-11-01', cost: 0 },
      { date: '2026-11-02', cost: 20 },
      { date: '2026-11-03', cost: 30 },
    ]);
  });

  it('can fill an explicit range for empty input', () => {
    const series = buildDailySeries([], { from: '2026-11-01', to: '2026-11-02' });

    expect(series).toEqual([
      { date: '2026-11-01', cost: 0 },
      { date: '2026-11-02', cost: 0 },
    ]);
  });

  it('clamps an inverted explicit range to the from day', () => {
    const series = buildDailySeries([], { from: '2026-11-03', to: '2026-11-01' });

    expect(series).toEqual([{ date: '2026-11-03', cost: 0 }]);
  });

  it('accepts Date objects, ISO strings and timestamps', () => {
    const series = buildDailySeries([
      { date: new Date(Date.UTC(2026, 10, 1)), cost: 1 },
      { date: '2026-11-02T12:00:00.000Z', cost: 2 },
      { date: Date.UTC(2026, 10, 3), cost: 3 },
    ]);

    expect(series).toEqual([
      { date: '2026-11-01', cost: 1 },
      { date: '2026-11-02', cost: 2 },
      { date: '2026-11-03', cost: 3 },
    ]);
  });

  it('coerces numeric-string costs', () => {
    expect(buildDailySeries([{ date: '2026-11-01', cost: '4.50' }])).toEqual([
      { date: '2026-11-01', cost: 4.5 },
    ]);
  });
});
