// Pure untagged-spend and zero-usage rule evaluation.
// No database, Express, or external dependencies.

// Missing usageQuantity counts as zero usage, never as positive usage.
function usageQuantityValue(record) {
  const value = record.usageQuantity;
  if (value === undefined || value === null) {
    return 0;
  }
  return Number(value);
}

function isBlank(value) {
  return value === undefined || value === null || String(value).trim() === '';
}

function roundCents(value) {
  return Math.round(value * 100) / 100;
}

function evaluateWasteRecord(record) {
  const issues = [];

  // Cost must not be negative.
  if (record.cost !== undefined && record.cost < 0) {
    issues.push({ field: 'cost', message: 'Cost cannot be negative' });
  }

  // Service is required and must not be blank.
  if (isBlank(record.service)) {
    issues.push({ field: 'service', message: 'Service is required and must not be blank' });
  }

  // Team and environment, if provided, must be non-blank strings.
  if (record.team !== undefined && record.team !== null && String(record.team).trim() === '') {
    issues.push({ field: 'team', message: 'Team must be a non-blank string' });
  }

  if (
    record.environment !== undefined &&
    record.environment !== null &&
    String(record.environment).trim() === ''
  ) {
    issues.push({ field: 'environment', message: 'Environment must be a non-blank string' });
  }

  const recordId = record.user && record.user._id ? record.user._id : null;
  return { recordId, issues };
}

// Aggregates per-record evaluations into rounded spend report totals.
function evaluateWasteRecords(records) {
  let untaggedSpend = 0;
  let zeroUsageSpend = 0;

  for (const record of records) {
    const cost = Number(record.cost || 0);

    // Untagged spend: service/team/environment blank.
    if (isBlank(record.service) || isBlank(record.team) || isBlank(record.environment)) {
      untaggedSpend += cost;
    }

    // Zero-usage spend: cost > 0 but usage quantity missing or 0 (not positive).
    if (cost > 0 && usageQuantityValue(record) === 0) {
      zeroUsageSpend += cost;
    }
  }

  return {
    untaggedSpend: roundCents(untaggedSpend),
    zeroUsageSpend: roundCents(zeroUsageSpend),
    records: records.map(evaluateWasteRecord),
  };
}

module.exports = { evaluateWasteRecord, evaluateWasteRecords };
