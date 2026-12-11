import 'dotenv/config';
import { createApp } from './app';
import { loadEnv } from './config/env';
import { createContainer } from './container';
import { createPrismaClient } from './repositories/prisma/client';

const env = loadEnv(process.env);
const prisma = createPrismaClient(env.databaseUrl);
const container = createContainer({ env, prisma });

const app = createApp(container.app);

const server = app.listen(env.port, () => {
  console.log(`API listening on port ${env.port} (${env.nodeEnv})`);
});

async function shutdown(): Promise<void> {
  server.close();
  await prisma.$disconnect();
}

process.on('SIGINT', () => void shutdown());
process.on('SIGTERM', () => void shutdown());
