# TDD log

Only real evidence is recorded here. RED output was captured from actual runs; hashes come from `git log`.
Phase 1 (foundation) covers test group T0 of the specification.

| Feature | RED evidence | GREEN evidence | REFACTOR evidence | Related commits |
|---|---|---|---|---|
| Test-database safety guard (0.1) | 5 of 6 tests failed: skeleton threw `Not implemented: assertSafeTestDatabase`. The password-leak test passed vacuously. | 6 of 6 pass | none | skeleton `1c0cc05`, RED `7d7de5d`, GREEN `69bf0be` |
| Environment config (0.2) | 5 of 6 failed: skeleton threw `Not implemented: loadEnv`. The secret-leak test passed vacuously. | 12 of 12 unit tests pass | Test helper changed to omit a variable without unused bindings (lint), same commit as GREEN | RED `544b1bb`, GREEN `44070c1` |
| Central error handler (0.5) | 7 of 7 failed: skeleton threw `Not implemented: errorHandler` | 19 of 19 unit tests pass | none | RED `202d273`, GREEN `fc937a1` |
| Health, JSON 404, malformed JSON (0.3, 0.4) | 4 of 4 failed on assertions: expected 200 / 503 / `ROUTE_NOT_FOUND` / `VALIDATION_ERROR`, received 404 and Express defaults | 23 of 23 pass (19 unit, 4 integration on PostgreSQL) | `notFound` signature trimmed for lint in the GREEN commit; unused skeleton helper removed in `220216f` | RED `638d5d7`, GREEN `2cdf023`, cleanup `220216f` |
| App shell smoke test (frontend harness) | 1 failed: heading not found | 1 of 1 passes; typecheck, lint and build pass | none | scaffold `9e67b3f`, RED `fc7791d`, GREEN `97b0dc5` |

## Caveats

- RED for the unit groups fails because the skeleton throws "Not implemented", not on a value assertion. The failure is real and not an import error, but it is weaker than an assertion mismatch.
- Not TDD: the Prisma schema, migration, Jest and ESLint configuration, Docker Compose and the server entry point (`bb65267`) were written as infrastructure. The server was smoke-tested by hand.
- The frontend smoke test checks tooling wiring, not product behaviour.
- History note: the first commit was amended once, locally and before any push, to add `.gitattributes` and preserve the two blank lines before the trailer (`6d7db21` became `71922f6`). No history has been rewritten since.
- `.github/workflows/ci.yml` (`75a5fda`) has not run on GitHub yet.

## Prisma spike

See `docs/architecture.md` (`d207717`). It is an experiment, not a TDD cycle.
