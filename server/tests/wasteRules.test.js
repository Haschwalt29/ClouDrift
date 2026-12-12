const { evaluateWasteRecord, evaluateWasteRecords } = require('../src/services/wasteRules');

describe('evaluateWasteRecord', () => {
  it('flags negative cost', () => {
    const record = { user: null, service: 'EC2', cost: -5 };
    expect(evaluateWasteRecord(record)).toEqual({
      recordId: null,
      issues: [{ field: 'cost', message: 'Cost cannot be negative' }],
    });
  });

  it('flags missing service', () => {
    const record = { user: null, service: '', cost: 1 };
    expect(evaluateWasteRecord(record)).toEqual({
      recordId: null,
      issues: [{ field: 'service', message: 'Service is required and must not be blank' }],
    });
  });

  it('flags empty team/environment strings', () => {
    const record = { user: null, service: 'S3', cost: 3.1, team: '', environment: '' };
    expect(evaluateWasteRecord(record)).toEqual({
      recordId: null,
      issues: [
        { field: 'team', message: 'Team must be a non-blank string' },
        { field: 'environment', message: 'Environment must be a non-blank string' },
      ],
    });
  });

  it('returns no issues for valid row', () => {
    const record = {
      user: null,
      service: 'EC2',
      cost: 12.4,
      usageType: 'BoxUsage',
      usageQuantity: 24,
      team: 'backend',
      environment: 'prod',
    };
    expect(evaluateWasteRecord(record)).toEqual({ recordId: null, issues: [] });
  });

  it('preserves user id when present', () => {
    const record = { user: { _id: 'abc123' }, service: 'RDS', cost: 7 };
    const result = evaluateWasteRecord(record);
    expect(result.recordId).toBe('abc123');
  });
});

describe('evaluateWasteRecords', () => {
  it('aggregates untagged spend with rounded cents', () => {
    const records = [
      { user: null, service: 'EC2', cost: 5.555, team: 'data', environment: 'prod' },
      { user: null, service: '', cost: 3.1, team: '', environment: '' },
    ];
    const result = evaluateWasteRecords(records);
    // row 2 has empty service, team, environment => untagged = 3.1
    expect(result.untaggedSpend).toBe(3.1);
  });

  it('groups zero-usage spend by service', () => {
    const records = [
      { user: null, service: 'EC2', cost: 10, usageQuantity: 0 },
      { user: null, service: 'EC2', cost: 5, usageQuantity: undefined },
      { user: null, service: 'S3', cost: 7, usageQuantity: 0 },
    ];
    const result = evaluateWasteRecords(records);
    // EC2: 10 + 5 = 15, S3: 7 => zeroUsageSpend = 22
    expect(result.zeroUsageByService).toEqual({ EC2: 15, S3: 7 });
    expect(result.zeroUsageSpend).toBe(22);
  });

  it('does not treat missing usageQuantity as positive usage', () => {
    const records = [
      { user: null, service: 'EC2', cost: 10, usageQuantity: undefined },
    ];
    const result = evaluateWasteRecords(records);
    expect(result.zeroUsageByService).toEqual({ EC2: 10 });
    expect(result.zeroUsageSpend).toBe(10);
  });

  it('does not count positive usage as zero-usage spend', () => {
    const records = [
      { user: null, service: 'EC2', cost: 10, usageQuantity: 5 },
    ];
    const result = evaluateWasteRecords(records);
    expect(result.zeroUsageByService).toEqual({});
    expect(result.zeroUsageSpend).toBe(0);
  });
});
