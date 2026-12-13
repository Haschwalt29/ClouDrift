process.env.JWT_SECRET = 'integration-test-secret';
jest.setTimeout(30000);

const request = require('supertest');
const mongoose = require('mongoose');
const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');
const app = require('../src/app');
const User = require('../src/models/User');
const Upload = require('../src/models/Upload');
const BillingRecord = require('../src/models/BillingRecord');

async function registerUser(email, password = 'password123') {
  const response = await request(app)
    .post('/api/auth/register')
    .send({ email, password });
  expect(response.status).toBe(201);
  return response.body;
}

function csvBuffer(lines) {
  return Buffer.from(lines.join('\n'), 'utf8');
}

beforeAll(async () => {
  const envPath = path.resolve(__dirname, '../.env');
  const env = dotenv.parse(fs.readFileSync(envPath));
  if (!env.MONGO_URI) {
    throw new Error('MONGO_URI is required in server/.env for integration tests');
  }

  const testUri = new URL(env.MONGO_URI);
  testUri.pathname = '/cloudrift_test';
  const databaseName = decodeURIComponent(testUri.pathname.replace(/^\/+/, ''));
  if (!databaseName.endsWith('_test')) {
    throw new Error('Refusing to run integration tests against a non-test database');
  }

  await mongoose.connect(testUri.toString());
}, 120000);

afterAll(async () => {
  if (mongoose.connection.readyState === 1) {
    try {
      await mongoose.connection.dropDatabase();
    } finally {
      await mongoose.disconnect();
    }
  } else {
    await mongoose.disconnect();
  }
});

beforeEach(async () => {
  await Promise.all([
    User.deleteMany({}),
    Upload.deleteMany({}),
    BillingRecord.deleteMany({}),
  ]);
});

describe('Auth', () => {
  test('registers a user, rejects duplicate email, and validates input', async () => {
    const registered = await request(app)
      .post('/api/auth/register')
      .send({ email: 'user@example.com', password: 'password123' });

    expect(registered.status).toBe(201);
    expect(registered.body).toEqual({
      token: expect.any(String),
      email: 'user@example.com',
    });
    expect(registered.body.passwordHash).toBeUndefined();

    const duplicate = await request(app)
      .post('/api/auth/register')
      .send({ email: 'user@example.com', password: 'password123' });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.message).toBe('Email already registered');

    const invalid = await request(app)
      .post('/api/auth/register')
      .send({ email: 'not-an-email', password: 'short' });
    expect(invalid.status).toBe(400);
    expect(invalid.body.error.details.length).toBeGreaterThan(0);
  });

  test('logs in correctly and uses the same message for wrong password and unknown email', async () => {
    await registerUser('login@example.com');

    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: 'login@example.com', password: 'password123' });
    expect(login.status).toBe(200);
    expect(login.body.token).toEqual(expect.any(String));
    expect(login.body.email).toBe('login@example.com');

    const wrongPassword = await request(app)
      .post('/api/auth/login')
      .send({ email: 'login@example.com', password: 'wrong-password' });
    const unknownEmail = await request(app)
      .post('/api/auth/login')
      .send({ email: 'missing@example.com', password: 'password123' });

    expect(wrongPassword.status).toBe(401);
    expect(unknownEmail.status).toBe(401);
    expect(wrongPassword.body.error.message).toBe('Invalid credentials');
    expect(unknownEmail.body.error.message).toBe(wrongPassword.body.error.message);
  });
});

describe('Protected routes', () => {
  test('rejects uploads and analytics summary without a token', async () => {
    const upload = await request(app).post('/api/uploads');
    const summary = await request(app).get('/api/analytics/summary');

    expect(upload.status).toBe(401);
    expect(summary.status).toBe(401);
  });
});

describe('CSV uploads', () => {
  test('imports a valid CSV and reports the inserted rowCount', async () => {
    const auth = await registerUser('upload@example.com');
    const response = await request(app)
      .post('/api/uploads')
      .set('Authorization', `Bearer ${auth.token}`)
      .attach(
        'file',
        csvBuffer([
          'date,service,usage_type,cost,usage_quantity,team,environment',
          '2026-11-01,EC2,compute,12.50,10,platform,prod',
          '2026-11-02,S3,storage,7.25,20,data,dev',
        ]),
        'valid.csv',
      );

    expect(response.status).toBe(201);
    expect(response.body.rowCount).toBe(2);
    expect(response.body.rejectedCount).toBe(0);
  });

  test('returns rejectedCount and line-numbered rowErrors for bad rows', async () => {
    const auth = await registerUser('badrows@example.com');
    const response = await request(app)
      .post('/api/uploads')
      .set('Authorization', `Bearer ${auth.token}`)
      .attach(
        'file',
        csvBuffer([
          'date,service,usage_type,cost,usage_quantity,team,environment',
          '2026-11-01,EC2,compute,12.50,10,platform,prod',
          'not-a-date,,compute,-1,10,platform,prod',
        ]),
        'bad.csv',
      );

    expect(response.status).toBe(201);
    expect(response.body.rowCount).toBe(1);
    expect(response.body.rejectedCount).toBe(1);
    expect(response.body.rowErrors).toEqual([
      expect.objectContaining({ line: 3 }),
    ]);
  });

  test('rejects a CSV missing a required column and rejects a missing file', async () => {
    const auth = await registerUser('missing-header@example.com');

    const missingColumn = await request(app)
      .post('/api/uploads')
      .set('Authorization', `Bearer ${auth.token}`)
      .attach(
        'file',
        csvBuffer([
          'date,service,team',
          '2026-11-01,EC2,platform',
        ]),
        'missing.csv',
      );
    expect(missingColumn.status).toBe(400);

    const noFile = await request(app)
      .post('/api/uploads')
      .set('Authorization', `Bearer ${auth.token}`);
    expect(noFile.status).toBe(400);
  });
});

describe('Analytics', () => {
  test('summary is correct and isolated between users', async () => {
    const first = await registerUser('first@example.com');
    await request(app)
      .post('/api/uploads')
      .set('Authorization', `Bearer ${first.token}`)
      .attach(
        'file',
        csvBuffer([
          'date,service,usage_type,cost,usage_quantity,team,environment',
          '2026-11-01,EC2,compute,100.125,10,Platform,prod',
          '2026-11-01,EC2,compute,20,5,Platform,prod',
          '2026-11-02,S3,storage,50.50,0,,',
        ]),
        'summary.csv',
      );

    const summary = await request(app)
      .get('/api/analytics/summary')
      .set('Authorization', `Bearer ${first.token}`);

    expect(summary.status).toBe(200);
    expect(summary.body.totalCost).toBe(170.63);
    expect(summary.body.recordCount).toBe(3);
    expect(summary.body.byService).toEqual([
      expect.objectContaining({ service: 'EC2', totalCost: 120.13, recordCount: 2 }),
      expect.objectContaining({ service: 'S3', totalCost: 50.5, recordCount: 1 }),
    ]);
    expect(summary.body.byTeam).toEqual([
      expect.objectContaining({ team: 'Platform', cost: 120.13 }),
      expect.objectContaining({ team: 'untagged', cost: 50.5 }),
    ]);
    expect(summary.body.byDay).toEqual([
      { date: '2026-11-01', cost: 120.13 },
      { date: '2026-11-02', cost: 50.5 },
    ]);

    const second = await registerUser('second@example.com');
    const secondSummary = await request(app)
      .get('/api/analytics/summary')
      .set('Authorization', `Bearer ${second.token}`);
    expect(secondSummary.status).toBe(200);
    expect(secondSummary.body.totalCost).toBe(0);
    expect(secondSummary.body.recordCount).toBe(0);
    expect(secondSummary.body.byService).toEqual([]);
  });

  test('rejects an invalid from date', async () => {
    const auth = await registerUser('date@example.com');
    const response = await request(app)
      .get('/api/analytics/summary?from=not-a-date')
      .set('Authorization', `Bearer ${auth.token}`);

    expect(response.status).toBe(400);
  });
});

describe('Anomalies', () => {
  test('finds an 8x spike after ten flat days', async () => {
    const auth = await registerUser('anomaly@example.com');
    const lines = [
      'date,service,usage_type,cost,usage_quantity,team,environment',
    ];
    for (let day = 1; day <= 10; day += 1) {
      lines.push(`2026-11-${String(day).padStart(2, '0')},EC2,compute,10,1,platform,prod`);
    }
    lines.push('2026-11-11,EC2,compute,80,1,platform,prod');

    const upload = await request(app)
      .post('/api/uploads')
      .set('Authorization', `Bearer ${auth.token}`)
      .attach('file', csvBuffer(lines), 'anomaly.csv');
    expect(upload.status).toBe(201);

    const response = await request(app)
      .get('/api/analytics/anomalies')
      .set('Authorization', `Bearer ${auth.token}`);

    expect(response.status).toBe(200);
    const spike = response.body.anomalies.find(
      (anomaly) => anomaly.service === 'EC2' && anomaly.date === '2026-11-11',
    );
    expect(spike).toBeDefined();
    expect(spike.cost).toBe(80);
  });
});
