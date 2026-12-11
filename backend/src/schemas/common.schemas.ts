import { z } from 'zod';

// SKELETON: accepts any string as an id. Replaced in the GREEN commit.
export const idParamSchema = z.looseObject({ id: z.string() });
