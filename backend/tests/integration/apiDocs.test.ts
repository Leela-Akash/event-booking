import OpenAPISchemaValidator from 'openapi-schema-validator';
import request from 'supertest';
import { buildOpenApiDocument } from '../../src/openapi/buildOpenApiDocument';
import { createTestContext } from '../helpers/testApp';

const { prisma, app } = createTestContext();

const PAGE = '/api/docs/';
const ORIGIN = 'http://localhost';

afterAll(async () => {
  await prisma.$disconnect();
});

/** The directive's value, or the default-src fallback the browser would use. */
function effectiveDirective(csp: string, name: string): string {
  const directives = new Map(
    csp.split(';').map((part) => {
      const [key = '', ...values] = part.trim().split(/\s+/);
      return [key, values.join(' ')] as const;
    }),
  );
  return directives.get(name) ?? directives.get('default-src') ?? '';
}

function referencedAssets(html: string) {
  const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)].map((match) => ({
    attributes: match[1] ?? '',
    body: (match[2] ?? '').trim(),
    src: /\bsrc\s*=\s*["']([^"']+)["']/i.exec(match[1] ?? '')?.[1],
  }));
  const stylesheets = [...html.matchAll(/<link\b[^>]*>/gi)]
    .map((match) => match[0])
    .filter((tag) => /rel\s*=\s*["']stylesheet["']/i.test(tag))
    .map((tag) => /\bhref\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1]);
  return { scripts, stylesheets };
}

describe('GET /api/docs serves Swagger UI (11.2)', () => {
  it('answers an anonymous caller with the Swagger UI page', async () => {
    const response = await request(app).get(PAGE);

    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toMatch(/text\/html/);
    expect(response.text).toMatch(/swagger-ui/i);
  });

  it('redirects /api/docs to /api/docs/, so the relative asset links resolve', async () => {
    const response = await request(app).get('/api/docs').redirects(0);

    expect([301, 302, 307, 308]).toContain(response.status);
    expect(response.headers.location).toBe(PAGE);
  });

  it('references only same-origin scripts and stylesheets, and every one of them is served', async () => {
    const page = await request(app).get(PAGE);
    expect(page.status).toBe(200);
    const { scripts, stylesheets } = referencedAssets(page.text);
    expect(scripts.filter((script) => script.src).length).toBeGreaterThanOrEqual(2);
    expect(stylesheets.length).toBeGreaterThanOrEqual(1);

    const sources = [...scripts.map((script) => script.src), ...stylesheets];
    for (const source of sources) {
      expect(source).toBeDefined();
      const url = new URL(source ?? '', `${ORIGIN}${PAGE}`);
      expect(url.origin).toBe(ORIGIN);
      const asset = await request(app).get(`${url.pathname}${url.search}`);
      expect({ source, status: asset.status }).toEqual({ source, status: 200 });
    }
  });

  it('uses no inline script and no inline event handler, so the CSP needs no relaxing', async () => {
    const page = await request(app).get(PAGE);
    expect(page.status).toBe(200);

    const { scripts } = referencedAssets(page.text);
    expect(scripts.length).toBeGreaterThan(0);
    for (const script of scripts) {
      expect(script.src).toBeDefined();
      expect(script.body).toBe('');
    }
    expect(page.text).not.toMatch(/\son[a-z]+\s*=\s*["']/i);
  });

  it('keeps the Content-Security-Policy on the docs page, without unsafe-inline for scripts', async () => {
    const page = await request(app).get(PAGE);

    expect(page.status).toBe(200);
    const csp = String(page.headers['content-security-policy']);
    expect(csp).toContain("default-src 'self'");
    const scriptPolicy = effectiveDirective(csp, 'script-src');
    expect(scriptPolicy).toContain("'self'");
    expect(scriptPolicy).not.toMatch(/'unsafe-inline'|'unsafe-eval'|\*/);
  });

  it('keeps the strict policy on the API itself: the docs page did not loosen it globally', async () => {
    const health = await request(app).get('/api/health');

    const csp = String(health.headers['content-security-policy']);
    expect(csp).toContain("default-src 'self'");
    expect(effectiveDirective(csp, 'script-src')).not.toMatch(/'unsafe-inline'|'unsafe-eval'|\*/);
  });
});

describe('GET /api/docs/openapi.json (11.2)', () => {
  it('serves the document as JSON to an anonymous caller', async () => {
    const response = await request(app).get('/api/docs/openapi.json');

    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toMatch(/application\/json/);
  });

  it('is a valid OpenAPI 3 document that describes the API', async () => {
    const response = await request(app).get('/api/docs/openapi.json');

    expect(response.status).toBe(200);
    expect(String(response.body.openapi)).toMatch(/^3\./);
    expect(Object.keys(response.body.paths ?? {}).length).toBeGreaterThan(0);
    const result = new OpenAPISchemaValidator({ version: 3 }).validate(response.body);
    expect(result.errors).toEqual([]);
  });

  it('tells a caller the limit on the price filters, so a 400 for a huge value is not a surprise', async () => {
    const response = await request(app).get('/api/docs/openapi.json');

    const description = response.body.paths['/api/events/search'].get.description as string;
    expect(description).toContain('at most 2147483647');
  });

  it('documents that editing an event that has started is refused with 409 EVENT_STARTED', async () => {
    const response = await request(app).get('/api/docs/openapi.json');

    const put = response.body.paths['/api/events/{id}'].put;
    expect(put.description).toContain('EVENT_STARTED');
    expect(put.responses['409'].description).toContain('EVENT_STARTED');
    // The other 409 this operation already had stays documented.
    expect(put.responses['409'].description).toContain('EVENT_CODE_EXISTS');
  });

  it('is exactly the document the code generates, not a stale copy', async () => {
    const response = await request(app).get('/api/docs/openapi.json');

    expect(response.status).toBe(200);
    expect(response.body).toEqual(JSON.parse(JSON.stringify(buildOpenApiDocument())));
  });
});
