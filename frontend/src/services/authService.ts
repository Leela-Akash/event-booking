import type { LoginResult } from './types';

export function login(email: string, password: string): Promise<LoginResult> {
  void email;
  void password;
  return Promise.resolve({
    token: '',
    expiresIn: 0,
    user: { id: '', name: '', email: '', role: 'USER', createdAt: '' },
  });
}
