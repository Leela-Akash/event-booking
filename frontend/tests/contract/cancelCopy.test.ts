import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { CANCEL_ERRORS } from '../msw/cancelCopy';

const service = readFileSync(
  resolve(__dirname, '../../../backend/src/services/BookingService.ts'),
  'utf8',
);

describe('the cancel copy the frontend tests rely on is still what the backend says', () => {
  it.each(Object.entries(CANCEL_ERRORS))(
    '%s keeps its status, code and message',
    (_name, entry) => {
      expect(service).toContain(`'${entry.code}'`);
      expect(service).toContain(entry.message);
      expect(service).toMatch(new RegExp(`AppError\\(\\s*${entry.status},\\s*'${entry.code}'`));
    },
  );
});
