import request from 'supertest';
import { createAppWith, createTestContext } from '../helpers/testApp';

const context = createTestContext();
const { prisma } = context;
const defaultSecurity = context.container.app.security;

afterAll(async () => {
  await prisma.$disconnect();
});

describe('auth hardening', () => {
  it('answers 429 RATE_LIMITED once a client exceeds the login attempt limit', async () => {
    const app = createAppWith(context, {
      security: { ...defaultSecurity, authRateLimit: { windowMs: 60_000, limit: 3 } },
    });
    const attempt = () =>
      request(app)
        .post('/api/auth/login')
        .send({ email: 'nobody@example.com', password: 'x1y2z3w4' });

    for (let i = 0; i < 3; i += 1) {
      expect((await attempt()).status).toBe(401);
    }
    const blocked = await attempt();

    expect(blocked.status).toBe(429);
    expect(blocked.body).toEqual({ error: { code: 'RATE_LIMITED', message: expect.any(String) } });
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
    // The limit guards the auth routes only; the rest of the API is not throttled by it.
    expect((await request(app).get('/api/health')).status).toBe(200);
  });

  it('sets security headers and does not announce the framework', async () => {
    const response = await request(context.app).get('/api/health');

    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['x-frame-options']).toBe('SAMEORIGIN');
    expect(response.headers['strict-transport-security']).toMatch(/max-age=\d+/);
    expect(response.headers['x-powered-by']).toBeUndefined();
  });

  it('allows only the configured CORS origins, including the preflight request', async () => {
    const allowed = 'https://app.example.com';
    const app = createAppWith(context, {
      security: { ...defaultSecurity, corsOrigins: [allowed] },
    });

    const fromAllowed = await request(app).get('/api/health').set('Origin', allowed);
    const fromStranger = await request(app)
      .get('/api/health')
      .set('Origin', 'https://evil.example.net');
    const preflight = await request(app)
      .options('/api/auth/login')
      .set('Origin', allowed)
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'content-type,authorization');

    expect(fromAllowed.headers['access-control-allow-origin']).toBe(allowed);
    expect(fromStranger.headers['access-control-allow-origin']).toBeUndefined();
    expect(preflight.status).toBe(204);
    expect(preflight.headers['access-control-allow-origin']).toBe(allowed);
    expect(preflight.headers['access-control-allow-headers']).toMatch(/authorization/i);
  });
});
