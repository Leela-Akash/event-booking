import { randomUUID } from 'node:crypto';
import type { RequestHandler } from 'express';
import request from 'supertest';
import { createApiMounts } from '../../src/app';
import { buildOpenApiDocument } from '../../src/openapi/buildOpenApiDocument';
import { createUserWithToken } from '../helpers/factories';
import { createTestContext, resetDatabase } from '../helpers/testApp';

/**
 * The drift guard: the documentation must describe the routes that are really mounted, with the
 * same methods and paths, and must say which of them need a login or an administrator. Whether a
 * route is protected or admin-only is not a list kept here: it is measured by calling the real
 * app without a token (401 means protected) and with a USER token (403 means admin only).
 */
const { prisma, app, container } = createTestContext();

type Json = Record<string, unknown>;

interface Layer {
  route?: { path: string; methods: Record<string, boolean> };
  handle?: { stack?: unknown };
}

interface MountedRoute {
  key: string;
  method: string;
  expressPath: string;
  openApiPath: string;
}

const passThrough: RequestHandler = (_req, _res, next) => next();
const mounts = createApiMounts(container.app, passThrough);
const spec = buildOpenApiDocument() as unknown as Json;
const SAMPLE_ID = randomUUID();

const obj = (value: unknown): Json =>
  value !== null && typeof value === 'object' ? (value as Json) : {};

// An Express router is a function that carries a `stack`, so it is not an "object" to obj().
const layersOf = (router: unknown) => ((router as { stack?: Layer[] }).stack ?? []) as Layer[];

function mountedRoutes(): MountedRoute[] {
  const routes: MountedRoute[] = [];
  for (const mount of mounts) {
    for (const layer of layersOf(mount.router)) {
      if (!layer.route) continue;
      const path = `${mount.path}${layer.route.path === '/' ? '' : layer.route.path}`;
      for (const method of Object.keys(layer.route.methods)) {
        routes.push({
          key: `${method.toUpperCase()} ${path.replace(/:([A-Za-z]+)/g, '{$1}')}`,
          method: method.toUpperCase(),
          expressPath: path,
          openApiPath: path.replace(/:([A-Za-z]+)/g, '{$1}'),
        });
      }
    }
  }
  return routes;
}

const routes = mountedRoutes();

function operationOf(route: MountedRoute): Json | undefined {
  const item = obj(obj(spec.paths)[route.openApiPath]);
  const operation = item[route.method.toLowerCase()];
  return operation ? obj(operation) : undefined;
}

const statusesOf = (operation: Json) => Object.keys(obj(operation.responses));

const needsBearer = (operation: Json) =>
  Array.isArray(operation.security) &&
  operation.security.some((requirement) => 'bearerAuth' in obj(requirement));

function send(route: MountedRoute, token?: string) {
  const path = route.expressPath.replace(':id', SAMPLE_ID);
  const client = request(app) as unknown as Record<string, (url: string) => request.Test>;
  const call = client[route.method.toLowerCase()]!(path).type('json').send({});
  return token ? call.set('Authorization', `Bearer ${token}`) : call;
}

interface Measured {
  public: MountedRoute[];
  protectedOnly: MountedRoute[];
  admin: MountedRoute[];
}

let measured: Measured;

beforeAll(async () => {
  await resetDatabase(prisma);
  const user = await createUserWithToken(prisma, container, 'USER');
  measured = { public: [], protectedOnly: [], admin: [] };
  for (const route of routes) {
    const anonymous = await send(route);
    if (anonymous.status !== 401) {
      measured.public.push(route);
      continue;
    }
    const asUser = await send(route, user.token);
    (asUser.status === 403 ? measured.admin : measured.protectedOnly).push(route);
  }
});

afterAll(async () => {
  await resetDatabase(prisma);
  await prisma.$disconnect();
});

/** One line per broken route, so a failure names exactly what drifted. */
function violations(
  selected: MountedRoute[],
  check: (operation: Json, route: MountedRoute) => string | undefined,
): string[] {
  return selected.flatMap((route) => {
    const operation = operationOf(route);
    if (!operation) return [`${route.key}: not in the spec`];
    const problem = check(operation, route);
    return problem ? [`${route.key}: ${problem}`] : [];
  });
}

describe('the mount table covers the app (11.3)', () => {
  it('lists every router the app mounts, plus the one documentation router', () => {
    const mountedRouters = layersOf((app as unknown as { router: unknown }).router).filter(
      (layer) => Array.isArray(layer.handle?.stack),
    );

    // The API table, and the documentation router, which is deliberately not an API route.
    expect(mountedRouters).toHaveLength(mounts.length + 1);
  });

  it('has no router nested inside a listed router, which this guard could not see into', () => {
    const nested = mounts.flatMap((mount) =>
      layersOf(mount.router).filter((layer) => Array.isArray(layer.handle?.stack)),
    );

    expect(nested).toHaveLength(0);
  });

  it('finds the routes, and measures three public routes', () => {
    expect(routes.length).toBeGreaterThanOrEqual(13);
    expect(measured.public.map((route) => route.key).sort()).toEqual([
      'GET /api/health',
      'POST /api/auth/login',
      'POST /api/auth/register',
    ]);
    expect(measured.admin.length).toBeGreaterThanOrEqual(5);
    expect(measured.protectedOnly.length).toBeGreaterThanOrEqual(5);
  });
});

describe('every mounted route is documented, and only those (11.3)', () => {
  it('documents every route mounted in Express with the same method and path', () => {
    const missing = routes.filter((route) => !operationOf(route)).map((route) => route.key);

    expect(missing).toEqual([]);
  });

  it('documents nothing that is not mounted', () => {
    const mounted = new Set(routes.map((route) => route.key));
    const documented = Object.entries(obj(spec.paths)).flatMap(([path, item]) =>
      ['get', 'post', 'put', 'patch', 'delete']
        .filter((method) => method in obj(item))
        .map((method) => `${method.toUpperCase()} ${path}`),
    );

    expect(documented.filter((key) => !mounted.has(key))).toEqual([]);
  });

  it('declares every path parameter', () => {
    const problems = violations(routes, (operation, route) => {
      const wanted = [...route.openApiPath.matchAll(/\{(\w+)\}/g)].map((match) => match[1]);
      const declared = ((operation.parameters ?? []) as unknown[])
        .map(obj)
        .filter((parameter) => parameter.in === 'path')
        .map((parameter) => parameter.name);
      return wanted.every((name) => declared.includes(name))
        ? undefined
        : `declares ${JSON.stringify(declared)}, route has ${JSON.stringify(wanted)}`;
    });

    expect(problems).toEqual([]);
  });
});

describe('security is documented the way it is enforced (11.3)', () => {
  it('protected routes (401 without a token) declare bearer security and a 401 response', () => {
    const problems = violations([...measured.protectedOnly, ...measured.admin], (operation) =>
      needsBearer(operation) && statusesOf(operation).includes('401')
        ? undefined
        : 'must declare bearerAuth security and a 401 response',
    );

    expect(problems).toEqual([]);
  });

  it('admin routes (403 for a USER) declare a 403 response', () => {
    const problems = violations(measured.admin, (operation) =>
      statusesOf(operation).includes('403') ? undefined : 'must declare a 403 response',
    );

    expect(problems).toEqual([]);
  });

  it('declares 403 only on admin routes', () => {
    const problems = violations([...measured.public, ...measured.protectedOnly], (operation) =>
      statusesOf(operation).includes('403') ? 'declares 403 but is not admin-only' : undefined,
    );

    expect(problems).toEqual([]);
  });

  it('public routes declare no security requirement', () => {
    const problems = violations(measured.public, (operation) =>
      needsBearer(operation) ? 'is public but requires bearerAuth' : undefined,
    );

    expect(problems).toEqual([]);
  });
});

describe('errors are documented where the code produces them (11.3)', () => {
  it('routes with an {id} declare 400, because a malformed id is refused', () => {
    const withId = routes.filter((route) => route.openApiPath.includes('{id}'));

    expect(withId.length).toBeGreaterThan(0);
    const problems = violations(withId, (operation) =>
      statusesOf(operation).includes('400') ? undefined : 'must declare a 400 response',
    );
    expect(problems).toEqual([]);
  });

  it('routes with a request body declare 400', () => {
    const withBody = routes.filter((route) => ['POST', 'PUT'].includes(route.method));
    const problems = violations(
      withBody.filter((route) => !route.openApiPath.endsWith('/cancel')),
      (operation) =>
        'requestBody' in operation && statusesOf(operation).includes('400')
          ? undefined
          : 'must declare a request body and a 400 response',
    );

    expect(withBody.length).toBeGreaterThan(0);
    expect(problems).toEqual([]);
  });

  it('cancel documents ownership: 404 for a booking that is not yours, and 409', () => {
    const cancel = routes.filter((route) => route.openApiPath === '/api/bookings/{id}/cancel');

    expect(cancel).toHaveLength(1);
    const problems = violations(cancel, (operation) => {
      const statuses = statusesOf(operation);
      return statuses.includes('404') && statuses.includes('409')
        ? undefined
        : `declares ${JSON.stringify(statuses)}; must include 404 and 409`;
    });
    expect(problems).toEqual([]);
  });
});
