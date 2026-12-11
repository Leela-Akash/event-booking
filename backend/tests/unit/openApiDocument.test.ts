import { buildOpenApiDocument } from '../../src/openapi/buildOpenApiDocument';
import { EVENT_CATEGORIES } from '../../src/types/event';

type Json = Record<string, unknown>;

const doc = buildOpenApiDocument() as unknown as Json;
const METHODS = ['get', 'post', 'put', 'patch', 'delete'];

const obj = (value: unknown): Json =>
  value !== null && typeof value === 'object' ? (value as Json) : {};

function dig(value: unknown, ...keys: string[]): unknown {
  return keys.reduce<unknown>((current, key) => obj(current)[key], value);
}

/** Follows a "#/components/schemas/Name" reference; anything else is returned as it is. */
function resolve(value: unknown): Json {
  const node = obj(value);
  const ref = node.$ref;
  if (typeof ref === 'string' && ref.startsWith('#/components/schemas/')) {
    return obj(dig(doc, 'components', 'schemas', ref.split('/').pop() ?? ''));
  }
  return node;
}

const property = (schema: Json, name: string) => resolve(obj(schema.properties)[name]);

function bodyOf(path: string, method: string): Json {
  return resolve(
    dig(doc, 'paths', path, method, 'requestBody', 'content', 'application/json', 'schema'),
  );
}

function operations(): Array<{ key: string; operation: Json }> {
  const found: Array<{ key: string; operation: Json }> = [];
  for (const [path, item] of Object.entries(obj(doc.paths))) {
    for (const method of METHODS) {
      const operation = obj(item)[method];
      if (operation)
        found.push({ key: `${method.toUpperCase()} ${path}`, operation: obj(operation) });
    }
  }
  return found;
}

const statusesOf = (operation: Json) => Object.keys(obj(operation.responses));

describe('buildOpenApiDocument basics (11.1)', () => {
  it('is an OpenAPI 3 document with a title and a version', () => {
    expect(String(doc.openapi)).toMatch(/^3\./);
    expect(String(dig(doc, 'info', 'title'))).not.toBe('');
    expect(String(dig(doc, 'info', 'version'))).not.toBe('');
  });

  it('documents every endpoint: at least the 13 the API exposes', () => {
    expect(operations().length).toBeGreaterThanOrEqual(13);
  });

  it('declares bearerAuth as an HTTP bearer JWT scheme, so a token can be pasted into Authorize', () => {
    expect(dig(doc, 'components', 'securitySchemes', 'bearerAuth')).toEqual({
      type: 'http',
      scheme: 'bearer',
      bearerFormat: 'JWT',
    });
  });

  it('describes the error body as { error: { code, message, details? } }', () => {
    const error = property(resolve({ $ref: '#/components/schemas/ErrorResponse' }), 'error');

    expect(Object.keys(obj(error.properties)).sort()).toEqual(['code', 'details', 'message']);
    expect(error.required).toEqual(expect.arrayContaining(['code', 'message']));
    expect(error.required).not.toContain('details');
  });

  it('never mentions a password hash anywhere in the document', () => {
    const text = JSON.stringify(doc);

    expect(operations().length).toBeGreaterThan(0);
    expect(text).not.toMatch(/passwordHash|password_hash/);
  });
});

describe('buildOpenApiDocument is generated from the real validation rules (11.1)', () => {
  it('book: tickets is an integer from 1 to 10, required, and nothing else is allowed', () => {
    const body = bodyOf('/api/events/{id}/book', 'post');

    expect(property(body, 'tickets')).toMatchObject({ type: 'integer', minimum: 1, maximum: 10 });
    expect(body.required).toEqual(['tickets']);
    expect(body.additionalProperties).toBe(false);
  });

  it('add-seats: seats is an integer from 1 to 100000, and nothing else is allowed', () => {
    const body = bodyOf('/api/events/{id}/add-seats', 'post');

    expect(property(body, 'seats')).toMatchObject({ type: 'integer', minimum: 1, maximum: 100000 });
    expect(body.additionalProperties).toBe(false);
  });

  it('create event: seats and price limits, and the category list, match the schema', () => {
    const body = bodyOf('/api/events', 'post');

    expect(property(body, 'totalSeats')).toMatchObject({
      type: 'integer',
      minimum: 1,
      maximum: 1_000_000,
    });
    expect(property(body, 'ticketPriceInPaise')).toMatchObject({
      type: 'integer',
      minimum: 0,
      maximum: 10_000_000,
    });
    expect(property(body, 'category').enum).toEqual([...EVENT_CATEGORIES]);
    expect(body.additionalProperties).toBe(false);
  });

  it('update event: totalSeats and seatsAvailable cannot be sent', () => {
    const body = bodyOf('/api/events/{id}', 'put');

    expect(Object.keys(obj(body.properties)).length).toBeGreaterThan(0);
    expect(obj(body.properties)).not.toHaveProperty('totalSeats');
    expect(obj(body.properties)).not.toHaveProperty('seatsAvailable');
    expect(body.additionalProperties).toBe(false);
  });

  it('register: no role field, nothing else allowed, email and password required', () => {
    const body = bodyOf('/api/auth/register', 'post');

    expect(Object.keys(obj(body.properties)).sort()).toEqual(['email', 'name', 'password']);
    expect(body.additionalProperties).toBe(false);
    expect(body.required).toEqual(expect.arrayContaining(['email', 'password']));
  });

  it('describes the event and booking the API returns', () => {
    const event = resolve({ $ref: '#/components/schemas/Event' });
    const booking = resolve({ $ref: '#/components/schemas/Booking' });

    expect(Object.keys(obj(event.properties)).sort()).toEqual(
      [
        'category',
        'code',
        'createdAt',
        'id',
        'name',
        'seatsAvailable',
        'startsAt',
        'ticketPriceInPaise',
        'totalSeats',
        'updatedAt',
        'venue',
      ].sort(),
    );
    expect(property(booking, 'status').enum).toEqual(['CONFIRMED', 'CANCELLED']);
    expect(obj(booking.properties)).toHaveProperty('bookingReference');
    expect(obj(booking.properties)).toHaveProperty('totalPriceInPaise');
  });
});

describe('buildOpenApiDocument responses (11.1)', () => {
  it('gives every operation a summary and at least one success response', () => {
    const all = operations();

    expect(all.length).toBeGreaterThan(0);
    for (const { key, operation } of all) {
      expect({ key, summary: typeof operation.summary }).toEqual({ key, summary: 'string' });
      expect({ key, success: statusesOf(operation).some((status) => /^2/.test(status)) }).toEqual({
        key,
        success: true,
      });
    }
  });

  it('describes every error response with the shared ErrorResponse body', () => {
    const all = operations();

    expect(all.length).toBeGreaterThan(0);
    for (const { key, operation } of all) {
      for (const status of statusesOf(operation).filter((code) => /^[45]/.test(code))) {
        expect({
          key,
          status,
          ref: dig(operation, 'responses', status, 'content', 'application/json', 'schema', '$ref'),
        }).toEqual({ key, status, ref: '#/components/schemas/ErrorResponse' });
      }
    }
  });

  it('includes an example for every success response that has a JSON body', () => {
    const all = operations();

    expect(all.length).toBeGreaterThan(0);
    for (const { key, operation } of all) {
      for (const status of statusesOf(operation).filter((code) => /^2/.test(code))) {
        const json = obj(dig(operation, 'responses', status, 'content', 'application/json'));
        if (Object.keys(json).length === 0) continue;
        expect({ key, status, hasExample: 'example' in json || 'examples' in json }).toEqual({
          key,
          status,
          hasExample: true,
        });
      }
    }
  });

  it('documents the rate limit on register and login', () => {
    expect(statusesOf(obj(dig(doc, 'paths', '/api/auth/register', 'post')))).toContain('429');
    expect(statusesOf(obj(dig(doc, 'paths', '/api/auth/login', 'post')))).toContain('429');
  });
});
