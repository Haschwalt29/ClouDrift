const { parse } = require('csv-parse/sync');
const { z } = require('zod');

const MAX_REPORTED_ERRORS = 20;

const REQUIRED_HEADERS = ['date', 'service', 'cost'];

// CSV exports commonly use snake_case; map them onto the model fields.
const HEADER_ALIASES = {
  usage_type: 'usageType',
  usage_quantity: 'usageQuantity',
};

function normalizeRecord(record) {
  const normalized = {};

  Object.entries(record).forEach(([key, value]) => {
    normalized[HEADER_ALIASES[key] || key] = value;
  });

  return normalized;
}

// csv-parse hands every cell back as a string ('' for an absent value), so
// numbers and dates are coerced here and blank optional fields become undefined
// rather than Number('') === 0 or an Invalid Date.
const emptyToUndefined = (value) =>
  typeof value === 'string' && value.trim() === '' ? undefined : value;

const optionalNumber = z.preprocess(
  emptyToUndefined,
  z.coerce.number(),
);

const billingRowSchema = z.object({
  date: z.coerce.date({ error: 'Invalid date (expected YYYY-MM-DD)' }),
  service: z.string().trim().nonempty(),
  usageType: z.preprocess(
    emptyToUndefined,
    z.string().trim().nonempty().optional(),
  ),
  cost: z.coerce.number().nonnegative(),
  usageQuantity: optionalNumber.optional().default(0),
  team: z.preprocess(
    emptyToUndefined,
    z.string().trim().optional(),
  ),
  environment: z.preprocess(
    emptyToUndefined,
    z.string().trim().optional(),
  ),
});

class CsvParseError extends Error {
  constructor(message) {
    super(message);
    this.name = 'CsvParseError';
    this.status = 400;
  }
}

// Row numbers in errors are 1-based CSV lines: line 1 is the header row, so
// the first data row is line 2.
function parseBillingCsv(buffer) {
  let records;

  try {
    records = parse(buffer, {
      columns: true,
      bom: true,
      trim: true,
      skip_empty_lines: true,
      relax_column_count: true,
    });
  } catch (err) {
    throw new CsvParseError(err.message);
  }

  const validRows = [];
  const rowErrors = [];
  let rejectedCount = 0;

  // csv-parse only attaches columns to the first record, so an empty or
  // header-only file still needs the required-header check.
  const headers = (
    records.length
      ? Object.keys(records[0])
      : buffer
          .toString('utf8')
          .replace(/^\uFEFF/, '')
          .split(/\r?\n/)[0]
          .split(',')
          .map((header) => header.trim())
  ).map((header) => HEADER_ALIASES[header] || header);

  const missingHeaders = REQUIRED_HEADERS.filter(
    (header) => !headers.includes(header),
  );

  if (missingHeaders.length) {
    throw new CsvParseError(
      `Missing required column(s): ${missingHeaders.join(', ')}`,
    );
  }

  records.forEach((record, index) => {
    const result = billingRowSchema.safeParse(normalizeRecord(record));

    if (result.success) {
      validRows.push(result.data);
      return;
    }

    rejectedCount += 1;

    if (rowErrors.length < MAX_REPORTED_ERRORS) {
      const firstIssue = result.error.issues[0];
      rowErrors.push({
        line: index + 2,
        field: (firstIssue.path || []).join('.') || 'row',
        message: firstIssue.message,
      });
    }
  });

  return {
    rows: validRows,
    rejectedCount,
    rowErrors,
    totalRows: records.length,
  };
}

module.exports = {
  parseBillingCsv,
  CsvParseError,
  MAX_REPORTED_ERRORS,
};
