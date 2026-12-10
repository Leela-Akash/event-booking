import path from 'node:path';
import { config } from 'dotenv';

// Existing environment variables win, so CI can inject its own values.
config({ path: path.resolve(__dirname, '../../.env.test'), quiet: true });
process.env.NODE_ENV = 'test';
