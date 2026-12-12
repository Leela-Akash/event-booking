# Test report

Real output from one full run of both suites with coverage. Nothing here is estimated or rounded by hand.

| | |
| --- | --- |
| Date | 2026-12-12 |
| Commit | `9a21d0009cb6d48b943bf98da908223ce4cb4321` (`docs/readme-final` after merging `main` at PR #20; this report and the README are the only changes made after it) |
| Machine | Windows 11, Node v22.12.0 |
| Database | PostgreSQL 16 in the local Docker container from `docker-compose.yml`, `localhost:5433`, database `event_booking_test`. Never Neon or any hosted database: the backend test setup refuses any database whose name is not a test database. |

## Results

| Suite | Command (from the folder) | Suites / files | Tests | Failed | Time |
| --- | --- | --- | --- | --- | --- |
| Backend (Jest, unit + integration, run in band) | `npm run test:coverage` in `backend` | 35 of 35 passed | **675** passed | 0 | 68.7 s |
| Frontend (Vitest, jsdom) | `npm run test:coverage` in `frontend` | 49 of 49 passed | **931** passed | 0 | 152.4 s |
| **Total** | | **84** | **1,606** | **0** | |

Since the previous run of this report (commit `e742e91`, 664 backend and 931 frontend tests) PR #20 added 11 backend tests and no frontend tests: editing an event that has started is now refused with 409 `EVENT_STARTED` (and changes nothing), and `frontend/src/pages/ComingSoonPage.tsx` was deleted.

Of the backend's 675 tests, 400 are unit tests (20 suites, no database) and the rest are 15 integration suites that run against the real database, including the two concurrency suites (`bookingConcurrency`, `cancellationConcurrency`) that fire simultaneous requests at the last seats.

The backend enforces a coverage floor in `backend/jest.config.js` (lines at least 85%); the run passed it.

## Backend coverage

`jest --coverage` output, by folder (the per-file rows are in the tool's output; the lowest ones are listed below the table).

| Folder | % Stmts | % Branch | % Funcs | % Lines |
| --- | ---: | ---: | ---: | ---: |
| **All files** | **95.38** | **86** | **97.07** | **96.07** |
| `src` | 100 | 71.42 | 100 | 100 |
| `src/config` | 100 | 87.5 | 100 | 100 |
| `src/controllers` | 96.42 | 50 | 100 | 96.42 |
| `src/errors` | 100 | 100 | 100 | 100 |
| `src/middleware` | 100 | 100 | 100 | 100 |
| `src/openapi` | 98.55 | 75 | 100 | 100 |
| `src/repositories` | 100 | 100 | 100 | 100 |
| `src/repositories/prisma` | 85.71 | 70.58 | 97.05 | 87.64 |
| `src/routes` | 100 | 100 | 100 | 100 |
| `src/schemas` | 100 | 100 | 100 | 100 |
| `src/seed` | 85.41 | 86.04 | 78.94 | 85.55 |
| `src/services` | 97.2 | 93.93 | 100 | 97.7 |
| `src/types` | 100 | 100 | 100 | 100 |
| `src/utils` | 100 | 100 | 100 | 100 |

Lowest files:

- `src/seed/cli.ts`, 51.72% statements (lines 35 to 50). It is the thin wrapper that connects the real database; the seed's logic in `runSeed.ts` is 100%, and the wrapper was run by hand against a real database for this report's setup check.
- `src/repositories/prisma/PrismaEventRepository.ts`, 80.88% (uncovered lines 34, 50-51, 94, 110, 151, 167-170).
- `src/services/BookingService.ts`, 93.87% (lines 58, 94 and 99: guards that turn an impossible state into a 500 instead of a wrong answer).

## Frontend coverage

`vitest run --coverage` (v8), by folder. The tool lists only the files that are below 100% on some column, so a folder with nothing below 100% (for example `src/context`) does not appear in its table, and so it is not in this one either.

| Folder | % Stmts | % Branch | % Funcs | % Lines |
| --- | ---: | ---: | ---: | ---: |
| **All files** | **98.63** | **95.08** | **99.18** | **99.58** |
| `src` | 100 | 50 | 100 | 100 |
| `src/components` | 88.88 | 100 | 80 | 87.5 |
| `src/components/admin` | 97.12 | 93.02 | 100 | 100 |
| `src/components/booking` | 96.57 | 94.07 | 100 | 100 |
| `src/components/guards` | 100 | 95.83 | 100 | 100 |
| `src/components/ui` | 100 | 95.89 | 100 | 100 |
| `src/lib` | 98.93 | 96.45 | 100 | 98.98 |
| `src/pages` | 100 | 91.51 | 100 | 100 |
| `src/services` | 98.6 | 97.63 | 100 | 100 |
| `src/styleguide` | 85.71 | 100 | 66.66 | 92.3 |

Lowest files: the previous run of this report listed `src/pages/ComingSoonPage.tsx` at 0%. It was an unused placeholder page that nothing imported, and PR #20 deleted it, which is why `src/pages` is now at 100% statements, functions and lines. The lowest files now are `ErrorBoundary.tsx` at 88.88% (line 47), `authService.ts` at 88.88% statements (line 8) and the development-only style guide.

## What these numbers do not show

- Coverage says which lines ran, not that each one is checked well. The strongest evidence for the booking rules is the integration and concurrency tests, which assert on real database rows, not the percentages.
- The frontend tests run in jsdom with a mocked API (MSW), so layout, real focus behaviour and the cross-origin calls are not covered by them. Those were checked by hand in Chrome for each frontend group; the notes are in [tdd-log.md](tdd-log.md).
- CI (`.github/workflows/ci.yml`) runs the same backend and frontend commands on every push, plus a check that `frontend/src/services/api-types.ts` matches the backend's OpenAPI document. This report is from a local run, not from CI.
- No test ran against Neon, Render or Vercel. The deployed site was only probed with read-only requests (health, Swagger, the CORS header and the page itself).
