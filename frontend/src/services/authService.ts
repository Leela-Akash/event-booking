import { apiClient } from './apiClient';
import type { LoginResult } from './types';

export function login(email: string, password: string): Promise<LoginResult> {
  return apiClient.post<LoginResult>('/auth/login', { body: { email, password } });
}
