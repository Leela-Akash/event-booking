import { registerSchema } from '../schemas/auth.schemas';

export interface SeedConfig {
  adminEmail: string;
  adminPassword: string;
  bcryptRounds: number;
}

const DEFAULT_BCRYPT_ROUNDS = 12;
// Below 10 the admin password is cheap to crack. Above 14 a single hash takes so long that
// seeding looks hung. The suite is the one place a low cost makes sense, to stay fast.
const MIN_BCRYPT_ROUNDS = 10;
const MAX_BCRYPT_ROUNDS = 14;

/**
 * Reads and checks ADMIN_EMAIL, ADMIN_PASSWORD and BCRYPT_ROUNDS before anything is written.
 * The email and password follow the same rules as registration. Every problem is reported at
 * once, by variable name and rule, and a value is never repeated in the message.
 */
export function parseSeedConfig(env: NodeJS.ProcessEnv): SeedConfig {
  const problems: string[] = [];

  const email = registerSchema.shape.email.safeParse(env.ADMIN_EMAIL);
  if (!env.ADMIN_EMAIL) {
    problems.push('ADMIN_EMAIL: is required');
  } else if (!email.success) {
    problems.push(...email.error.issues.map((issue) => `ADMIN_EMAIL: ${issue.message}`));
  }

  const password = registerSchema.shape.password.safeParse(env.ADMIN_PASSWORD);
  if (!env.ADMIN_PASSWORD) {
    problems.push('ADMIN_PASSWORD: is required');
  } else if (!password.success) {
    problems.push(...password.error.issues.map((issue) => `ADMIN_PASSWORD: ${issue.message}`));
  }

  const rounds = parseRounds(env, problems);

  if (problems.length > 0 || !email.success || !password.success) {
    throw new Error(`Invalid seed configuration: ${problems.join('; ')}`);
  }
  return { adminEmail: email.data, adminPassword: password.data, bcryptRounds: rounds };
}

function parseRounds(env: NodeJS.ProcessEnv, problems: string[]): number {
  const raw = env.BCRYPT_ROUNDS;
  if (raw === undefined) return DEFAULT_BCRYPT_ROUNDS;
  if (!/^\d+$/.test(raw)) {
    problems.push('BCRYPT_ROUNDS: must be a whole number');
    return DEFAULT_BCRYPT_ROUNDS;
  }
  const rounds = Number(raw);
  if (rounds > MAX_BCRYPT_ROUNDS) {
    problems.push(
      `BCRYPT_ROUNDS: must be at most ${MAX_BCRYPT_ROUNDS}, because a higher cost makes seeding hang`,
    );
  } else if (rounds < MIN_BCRYPT_ROUNDS && env.NODE_ENV !== 'test') {
    problems.push(
      `BCRYPT_ROUNDS: must be at least ${MIN_BCRYPT_ROUNDS} (a lower cost is allowed only when NODE_ENV is "test")`,
    );
  }
  return rounds;
}
