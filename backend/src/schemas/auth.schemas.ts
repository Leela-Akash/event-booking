import { z } from 'zod';

// SKELETON: accepts anything shaped roughly right, performs no real validation
// and no normalisation. Replaced by the real rules in the GREEN commit.
export const registerSchema = z.looseObject({
  name: z.string(),
  email: z.string(),
  password: z.string(),
});

export const loginSchema = z.looseObject({
  email: z.string(),
  password: z.string(),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
