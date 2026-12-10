import { notImplemented } from '../utils/notImplemented';

export interface Env {
  nodeEnv: 'development' | 'test' | 'production';
  port: number;
  databaseUrl: string;
  jwtSecret: string;
  jwtExpiresInSeconds: number;
  bcryptRounds: number;
  corsOrigins: string[];
}

export function loadEnv(source: NodeJS.ProcessEnv): Env {
  return notImplemented('loadEnv', source);
}
