import { z } from 'zod';

/** Route parameter :id. A malformed id is a 400, never a database error. */
export const idParamSchema = z.strictObject({ id: z.uuid({ error: 'id must be a valid UUID' }) });
