import type { RequestHandler } from 'express';
import type { AppDependencies } from './app';
import type { Env } from './config/env';
import { createAuthController } from './controllers/auth.controller';
import type { PrismaClient } from './generated/prisma/client';
import { authenticate } from './middleware/authenticate';
import type { UserRepository } from './repositories/UserRepository';
import { PrismaUserRepository } from './repositories/prisma/PrismaUserRepository';
import { AuthService } from './services/AuthService';
import { systemClock, type Clock } from './utils/clock';
import { BcryptPasswordHasher } from './utils/passwordHasher';
import { TokenService } from './utils/tokenService';

export interface Container {
  app: AppDependencies;
  tokens: TokenService;
  users: UserRepository;
  authenticate: RequestHandler;
}

export interface ContainerOptions {
  env: Env;
  prisma: PrismaClient;
  clock?: Clock;
}

/** The composition root: the only place where concrete classes are chosen and wired. */
export function createContainer({ env, prisma, clock = systemClock }: ContainerOptions): Container {
  const users = new PrismaUserRepository(prisma);
  const hasher = new BcryptPasswordHasher(env.bcryptRounds);
  const tokens = new TokenService({
    secret: env.jwtSecret,
    expiresInSeconds: env.jwtExpiresInSeconds,
    clock,
  });
  const authService = new AuthService(users, hasher, tokens);

  return {
    app: {
      checkDatabase: async () => {
        await prisma.$queryRaw`SELECT 1`;
      },
      auth: createAuthController(authService, users),
    },
    tokens,
    users,
    authenticate: authenticate({ tokens, users }),
  };
}
