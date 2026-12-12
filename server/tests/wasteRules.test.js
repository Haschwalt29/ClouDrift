const { evaluateWasteRecord, evaluateWasteRecords } = require('../src/services/wasteRules');

describe('evaluateWasteRecord', () => {
  it('flags negative cost', () => {
    const record = { user: null, service: 'EC2', cost: -5 };
    expect(evaluateWasteRecord(record)).toEqual({
      recordId: null,
      issues: [{ field: 'cost', message: 'Cost cannot be negative' }],
    });
  });

  it('treats missing usageQuantity as zero and does not flag positive spend', () => {
    const record = { user: null, service: 'EC2', cost: 12.4, usageType: 'BoxUsage' };
    expect(evaluateWasteRecord(record)).toEqual({ recordId: null, issues: [] });
  });

  it('flags empty team/environment strings', () => {
    const record = { user: null, service: 'S3', cost: 3.1, usageType: 'TimedStorage', team: '', environment: '' };
    expect(evaluateWasteRecord(record)).toEqual({
      recordId: null,
      issues: [
        { field: 'team', message: 'Team must be a non-blank string' },
        { field: 'environment', message: 'Environment must be a non-blank string' },
      ],
    });
  });

  it('flags missing service', () => {
    const record = { user: null, service: '', cost: 1 };
    expect(evaluateWasteRecord(record)).toEqual({
      recordId: null,
      issues: [{ field: 'service', message: 'Service is required and must not be blank' }],
    });
  });

  it('returns no issues for valid row', () => {
    const record = { user: null, service: 'EC2', cost: 12.4, usageType: 'BoxUsage', usageQuantity: 24, team: 'backend', environment: 'prod' };
    expect(evaluateWasteRecord(record)).toEqual({ recordId: null, issues: [] });
  });
});

describe('evaluateWasteRecords', () => {
  it('aggregates untagged and zero-usage spend with rounded cents', () => {
    const records = [
      { user: null, service: 'EC2', cost: 12.456, usageQuantity: 0, team: 'backend', environment: 'prod' },
      { user: null, service: '', cost: 5.555, usageQuantity: 10, team: 'data', environment: 'prod' },
      { user: null, service: 'S3', cost: 3.1, usageQuantity: undefined, team: '', environment: '' },
      { user: null, service: 'RDS', cost: 7.99, usageQuantity: 5, team: 'backend', environment: 'prod' },
    ];
    const result = evaluateWasteRecords(records);
    // untagged: row 2 (service empty) + row 3 (team, env empty) = 5.555 + 3.1 = 8.655 → 8.65 (float rounding)
    // zero-usage: row 1 (usageQuantity 0) + row 3 (usageQuantity undefined) = 12.456 + 3.1 = 15.556 → 15.56
    expect(result.untaggedSpend).toBe(8.65);
    expect(result.zeroUsageSpend).toBe(15.56);
    expect(result.records.length).toBe(4);
  });

  it('does not treat missing usageQuantity as positive usage', () => {
    const records = [
      { user: null, service: 'EC2', cost: 10, usageQuantity: undefined },
    ];
    const result = evaluateWasteRecords(records);
    expect(result.zeroUsageSpend).toBe(10);
  });
});
