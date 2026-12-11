import type { RequestHandler } from 'express';
import type { AuthService } from '../services/AuthService';

export interface AuthController {
  register: RequestHandler;
  login: RequestHandler;
}

/** Translates HTTP to service calls and back. No business rules, no database access. */
export function createAuthController(service: AuthService): AuthController {
  return {
    register: async (req, res) => {
      const user = await service.register(req.body);
      res.status(201).json({ data: { user } });
    },

    login: async (req, res) => {
      const result = await service.login(req.body);
      res.status(200).json({ data: result });
    },
  };
}
