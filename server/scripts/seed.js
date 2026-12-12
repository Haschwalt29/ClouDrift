// Usage (from /server): npm run seed
// Creates a demo user with 60 days of billing data, including deliberate spikes and waste.
require('dotenv').config();
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const User = require('../src/models/User');
const Upload = require('../src/models/Upload');
const BillingRecord = require('../src/models/BillingRecord');

const DEMO = { email: 'demo@cloudrift.dev', password: 'demo12345' };
const DAYS = 60;

// Seeded random generator: the demo data is identical every run
function mulberry32(seed) {
  return function () {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = mulberry32(42);
const noise = (pct) => 1 + (rand() * 2 - 1) * pct; // +/- pct

const SERVICES = [
  { service: 'EC2', usageType: 'BoxUsage:t3.medium', base: 12, usage: 24, team: 'backend', environment: 'prod' },
  { service: 'RDS', usageType: 'InstanceUsage:db.t3.small', base: 8, usage: 24, team: 'backend', environment: 'prod' },
  { service: 'S3', usageType: 'TimedStorage-ByteHrs', base: 3, usage: 500, team: 'data', environment: 'prod' },
  { service: 'Lambda', usageType: 'Request', base: 1.2, usage: 120000, team: 'backend', environment: 'staging' },
  { service: 'CloudFront', usageType: 'DataTransfer-Out', base: 2, usage: 80, team: undefined, environment: 'prod' }, // untagged team
  { service: 'NATGateway', usageType: 'NatGateway-Hours', base: 6, usage: 24, team: undefined, environment: undefined }, // fully untagged
  { service: 'ElasticIP', usageType: 'IdleAddress', base: 0.5, usage: 0, team: 'ops', environment: 'dev' }, // paying for nothing
];

// Deliberate spikes: service -> { dayIndex: multiplier }
const SPIKES = { EC2: { 44: 4 }, Lambda: { 55: 6 } };

async function main() {
  await mongoose.connect(process.env.MONGO_URI);

  let user = await User.findOne({ email: DEMO.email });
  if (!user) {
    user = await User.create({
      email: DEMO.email,
      passwordHash: await bcrypt.hash(DEMO.password, 10),
    });
  }
  await BillingRecord.deleteMany({ user: user._id });
  await Upload.deleteMany({ user: user._id });

  const upload = await Upload.create({ user: user._id, filename: 'seed-data.csv' });

  const now = new Date();
  const start = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - (DAYS - 1));

  const records = [];
  for (let d = 0; d < DAYS; d++) {
    const date = new Date(start + d * 86400000);
    for (const s of SERVICES) {
      const spike = (SPIKES[s.service] && SPIKES[s.service][d]) || 1;
      const cost = Math.round(s.base * noise(0.08) * spike * 100) / 100;
      records.push({
        user: user._id,
        upload: upload._id,
        date,
        service: s.service,
        usageType: s.usageType,
        cost,
        usageQuantity: s.usage,
        team: s.team,
        environment: s.environment,
      });
    }
  }
  await BillingRecord.insertMany(records);
  await Upload.updateOne({ _id: upload._id }, { rowCount: records.length, rejectedCount: 0 });

  console.log(`Seeded ${records.length} records for ${DEMO.email} (password: ${DEMO.password})`);
  await mongoose.disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});