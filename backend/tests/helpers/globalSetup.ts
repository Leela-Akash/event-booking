import { execSync } from 'node:child_process';
import path from 'node:path';
import { config } from 'dotenv';
import { assertSafeTestDatabase } from './safeDatabase';

export default async function globalSetup(): Promise<void> {
  config({ path: path.resolve(__dirname, '../../.env.test'), quiet: true });
  const url = process.env.DATABASE_URL ?? '';
  assertSafeTestDatabase(url);
  execSync('npx prisma migrate deploy', {
    cwd: path.resolve(__dirname, '../..'),
    stdio: 'inherit',
    env: { ...process.env, NODE_ENV: 'test' },
  });
}
