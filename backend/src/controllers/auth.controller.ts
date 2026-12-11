import type { RequestHandler } from 'express';
import type { UserRepository } from '../repositories/UserRepository';
import type { AuthService } from '../services/AuthService';
import type { Role } from '../types/user';

export interface AuthController {
  register: RequestHandler;
  login: RequestHandler;
}

export function createAuthController(service: AuthService, users: UserRepository): AuthController {
  return {
    // SKELETON: a naive first draft that skips the service. It stores the password as
    // given, trusts a role from the body and returns the raw database row, hash included.
    // Replaced in the GREEN commit.
    register: async (req, res) => {
      const body = req.body as { name: string; email: string; password: string; role?: Role };
      const user = await users.create({
        name: body.name,
        email: body.email,
        passwordHash: body.password,
        role: body.role ?? 'USER',
      });
      res.status(201).json({ data: { user } });
    },

    login: async (req, res) => {
      const result = await service.login(req.body);
      res.status(200).json({ data: result });
    },
  };
}
