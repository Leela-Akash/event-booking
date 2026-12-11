import request from 'supertest';
import { createAppWith, createTestContext } from '../helpers/testApp';

const context = createTestContext();
const { prisma } = context;

afterAll(async () => {
  await prisma.$disconnect();
});

describe('GET /api/health', () => {
  it('returns 200 when the database is reachable', async () => {
    const app = createAppWith(context, {
      checkDatabase: async () => void (await prisma.$queryRaw`SELECT 1`),
    });

    const response = await request(app).get('/api/health');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'ok' });
  });

  it('returns 503 without leaking details when the database check fails', async () => {
    const app = createAppWith(context, {
      checkDatabase: async () => {
        throw new Error('connect ECONNREFUSED 10.0.0.5:5432');
      },
    });
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);

    const response = await request(app).get('/api/health');

    consoleError.mockRestore();
    expect(response.status).toBe(503);
    expect(response.body).toEqual({ status: 'unavailable' });
  });
});

describe('request pipeline', () => {
  const app = createAppWith(context, { checkDatabase: async () => undefined });

  it('answers unknown routes with a JSON 404', async () => {
    const response = await request(app).get('/api/does-not-exist');

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      error: { code: 'ROUTE_NOT_FOUND', message: 'Route GET /api/does-not-exist not found' },
    });
  });

  it('answers malformed JSON with a JSON 400', async () => {
    const response = await request(app)
      .post('/api/health')
      .set('Content-Type', 'application/json')
      .send('{"broken": ');

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });
});
