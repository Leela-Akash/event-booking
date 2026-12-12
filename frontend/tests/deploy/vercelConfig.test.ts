import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/*
 * frontend/vercel.json is what makes the deployed site safe and routable, and nothing else in the
 * test suite would notice if it were wrong: a deep link such as /bookings must still load the app,
 * and the Content-Security-Policy must stay strict. The one thing the owner fills in is the API's
 * origin in connect-src, so these tests accept the placeholder or a real https origin, but never a
 * wildcard, a path or a second host.
 */
const root = resolve(__dirname, '../..');
const configPath = resolve(root, 'vercel.json');

interface HeaderRule {
  source: string;
  headers: Array<{ key: string; value: string }>;
}
interface VercelConfig {
  rewrites?: Array<{ source: string; destination: string }>;
  headers?: HeaderRule[];
}

// A missing file is an assertion failure below, not a crash while the module loads.
const config: VercelConfig | undefined = existsSync(configPath)
  ? (JSON.parse(readFileSync(configPath, 'utf8')) as VercelConfig)
  : undefined;

const allPages = () => config?.headers?.find((rule) => rule.source === '/(.*)');
const headerValue = (name: string) =>
  allPages()?.headers.find((header) => header.key.toLowerCase() === name.toLowerCase())?.value;
const spaSource = () =>
  config?.rewrites?.find((entry) => entry.destination === '/index.html')?.source;

/** The Content-Security-Policy as { directive: [sources] }. */
function policy(): Record<string, string[]> {
  const directives: Record<string, string[]> = {};
  for (const part of (headerValue('Content-Security-Policy') ?? '').split(';')) {
    const [name, ...sources] = part.trim().split(/\s+/);
    if (name) directives[name] = sources;
  }
  return directives;
}

describe('frontend/vercel.json exists', () => {
  it('is present and is valid JSON', () => {
    expect(config).toBeDefined();
  });
});

describe('single-page-app routing', () => {
  it('sends page paths to index.html, and leaves /assets/ alone', () => {
    expect(spaSource()).toBe('/((?!assets/).*)');
  });

  it.each(['/bookings', '/events/3f2b8c1e-9d4a-4e6b-8f3a-1c2d3e4f5a6b', '/admin/events'])(
    'sends the page path %s to index.html, so a deep link or a refresh loads the app',
    (path) => {
      expect(spaSource()).toBeDefined();
      // Vercel anchors the pattern to the whole path.
      expect(new RegExp(`^${spaSource()}$`).test(path)).toBe(true);
    },
  );

  it('leaves a missing /assets/ file a plain 404, not an HTML page where a script was expected', () => {
    expect(spaSource()).toBeDefined();
    expect(new RegExp(`^${spaSource()}$`).test('/assets/index-gone.js')).toBe(false);
  });
});

describe('Content-Security-Policy', () => {
  it('allows scripts from this site only: no inline script, no eval, no other host', () => {
    expect(policy()['script-src']).toEqual(["'self'"]);
  });

  it('falls back to this site only for everything it does not list', () => {
    expect(policy()['default-src']).toEqual(["'self'"]);
  });

  it('allows network calls to this site and exactly one https API origin', () => {
    const sources = policy()['connect-src'] ?? [];

    expect(sources).toContain("'self'");
    const others = sources.filter((source) => source !== "'self'");
    expect(others).toHaveLength(1);
    // An origin only: https, a host, no wildcard, no path, no trailing slash.
    expect(others[0]).toMatch(/^https:\/\/[a-z0-9][a-z0-9.-]*[a-z0-9](:\d+)?$/i);
  });

  it('never loosens styles, fonts or images beyond this site (images may be data: for the icon)', () => {
    expect(policy()['style-src']).toEqual(["'self'"]);
    expect(policy()['font-src']).toEqual(["'self'"]);
    expect(policy()['img-src']).toEqual(["'self'", 'data:']);
  });

  it('forbids plugins, a changed base URL, form posts elsewhere, and framing by another site', () => {
    expect(policy()['object-src']).toEqual(["'none'"]);
    expect(policy()['base-uri']).toEqual(["'self'"]);
    expect(policy()['form-action']).toEqual(["'self'"]);
    expect(policy()['frame-ancestors']).toEqual(["'none'"]);
  });

  it("contains no 'unsafe-inline', no 'unsafe-eval' and no wildcard anywhere", () => {
    const value = headerValue('Content-Security-Policy') ?? '';

    expect(value).not.toBe('');
    expect(value).not.toMatch(/unsafe-inline|unsafe-eval|\*/);
  });
});

describe('the other security headers, on every page', () => {
  it.each([
    ['X-Content-Type-Options', 'nosniff'],
    ['X-Frame-Options', 'DENY'],
    ['Referrer-Policy', 'strict-origin-when-cross-origin'],
    ['Cross-Origin-Opener-Policy', 'same-origin'],
  ])('sends %s: %s', (name, value) => {
    expect(headerValue(name)).toBe(value);
  });

  it('sends Strict-Transport-Security for at least a year', () => {
    const maxAge = /max-age=(\d+)/.exec(headerValue('Strict-Transport-Security') ?? '')?.[1];

    expect(Number(maxAge)).toBeGreaterThanOrEqual(31_536_000);
  });

  it('switches off the browser features the app never uses', () => {
    const value = headerValue('Permissions-Policy') ?? '';

    for (const feature of ['camera', 'microphone', 'geolocation', 'payment']) {
      expect(value).toContain(`${feature}=()`);
    }
  });
});

describe('caching', () => {
  it('lets the browser keep the hashed files under /assets/ for a year', () => {
    const rule = config?.headers?.find((entry) => entry.source === '/assets/(.*)');

    expect(rule?.headers).toEqual([
      { key: 'Cache-Control', value: 'public, max-age=31536000, immutable' },
    ]);
  });
});

describe('index.html stays compatible with script-src self', () => {
  it('has one script, loaded from a file, and no inline script or style or handler', () => {
    const html = readFileSync(resolve(root, 'index.html'), 'utf8');
    const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];

    expect(scripts).toHaveLength(1);
    expect(scripts[0]?.[1]).toMatch(/\bsrc="/);
    expect(scripts[0]?.[2]?.trim()).toBe('');
    expect(html).not.toMatch(/<style\b|\sstyle=|\son[a-z]+=/i);
  });
});
