import { apiClient } from './apiClient';
import { unexpectedResponse } from './apiError';
import { isUser } from './sessionStore';
import type { LoginResult } from './types';

/** Checks the parts of a login reply the session is built from, so a bad one never signs anyone in. */
function isLoginResult(value: unknown): value is LoginResult {
  if (typeof value !== 'object' || value === null) return false;
  const reply = value as Record<string, unknown>;
  return (
    typeof reply.token === 'string' &&
    reply.token !== '' &&
    typeof reply.expiresIn === 'number' &&
    Number.isFinite(reply.expiresIn) &&
    reply.expiresIn > 0 &&
    isUser(reply.user)
  );
}

export async function login(email: string, password: string): Promise<LoginResult> {
  const result = await apiClient.post<unknown>('/auth/login', { body: { email, password } });
  if (!isLoginResult(result)) throw unexpectedResponse(200);
  return result;
}
