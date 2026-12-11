import { z } from 'zod';

// SKELETON: accepts any number of tickets and ignores unknown keys. Replaced in the GREEN
// commit.
export const bookSchema = z.looseObject({ tickets: z.number() });

export type BookInput = z.infer<typeof bookSchema>;
