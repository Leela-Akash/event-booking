import { runCli } from '../../src/seed/cli';
import type { SeedSummary } from '../../src/seed/runSeed';

const env = { ADMIN_EMAIL: 'admin@example.com', ADMIN_PASSWORD: 'SeedAdmin123' };

function setup(seed: () => Promise<SeedSummary>) {
  const logged: string[] = [];
  const errors: string[] = [];
  const deps = {
    seed,
    log: (message: string) => logged.push(message),
    error: (message: string) => errors.push(message),
  };
  return { deps, logged, errors };
}

describe('runCli (12.3)', () => {
  it('exits 0 and prints what the seed did', async () => {
    const summary: SeedSummary = {
      admin: 'created',
      eventsCreated: 12,
      eventsExisting: 0,
      expiredNotTouched: [],
    };
    const { deps, logged, errors } = setup(async () => summary);

    const code = await runCli(env, deps);

    const output = logged.join('\n');
    expect(output).toMatch(/admin: created/i);
    expect(output).toMatch(/12 created/);
    expect(code).toBe(0);
    expect(errors).toEqual([]);
  });

  it('lists an expired seeded event as "expired, not touched"', async () => {
    const summary: SeedSummary = {
      admin: 'existing',
      eventsCreated: 0,
      eventsExisting: 12,
      expiredNotTouched: ['DEMO-MUM-ROCK-01'],
    };
    const { deps, logged } = setup(async () => summary);

    await runCli(env, deps);

    expect(logged.join('\n')).toMatch(/expired, not touched.*DEMO-MUM-ROCK-01/);
  });

  it('exits 1 and prints the clear message when the seed fails', async () => {
    const { deps, logged, errors } = setup(async () => {
      throw new Error('Invalid seed configuration: ADMIN_EMAIL: is required');
    });

    const code = await runCli({}, deps);

    expect(errors.join('\n')).toContain('ADMIN_EMAIL: is required');
    expect(code).toBe(1);
    expect(logged).toEqual([]);
  });

  it('never prints the password, on success or on failure', async () => {
    const ok = setup(async () => ({
      admin: 'created' as const,
      eventsCreated: 12,
      eventsExisting: 0,
      expiredNotTouched: [],
    }));
    const failing = setup(async () => {
      throw new Error('boom');
    });

    await runCli(env, ok.deps);
    await runCli(env, failing.deps);

    // Something was printed in both cases, so an empty skeleton cannot pass by printing nothing.
    expect(ok.logged.length).toBeGreaterThan(0);
    expect(failing.errors.length).toBeGreaterThan(0);
    const everything = [...ok.logged, ...ok.errors, ...failing.logged, ...failing.errors].join(
      '\n',
    );
    expect(everything).not.toContain(env.ADMIN_PASSWORD);
  });
});
