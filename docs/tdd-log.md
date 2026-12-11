# TDD log

Only real evidence is recorded here. RED output was captured from actual runs; hashes come from `git log`.
Phase 1 (foundation) covers test group T0 of the specification, Phase 2 (auth) covers T1 and Phase 3 (events) covers T2.
Counts are the "failed / passed" totals recorded in each RED and GREEN commit message; "total" is the whole suite at that point.

| Feature | RED evidence | GREEN evidence | REFACTOR evidence | Related commits |
|---|---|---|---|---|
| Test-database safety guard (0.1) | 5 of 6 tests failed: skeleton threw `Not implemented: assertSafeTestDatabase`. The password-leak test passed vacuously. | 6 of 6 pass | none | skeleton `1c0cc05`, RED `7d7de5d`, GREEN `69bf0be` |
| Environment config (0.2) | 5 of 6 failed: skeleton threw `Not implemented: loadEnv`. The secret-leak test passed vacuously. | 12 of 12 unit tests pass | Test helper changed to omit a variable without unused bindings (lint), same commit as GREEN | RED `544b1bb`, GREEN `44070c1` |
| Central error handler (0.5) | 7 of 7 failed: skeleton threw `Not implemented: errorHandler` | 19 of 19 unit tests pass | none | RED `202d273`, GREEN `fc937a1` |
| Health, JSON 404, malformed JSON (0.3, 0.4) | 4 of 4 failed on assertions: expected 200 / 503 / `ROUTE_NOT_FOUND` / `VALIDATION_ERROR`, received 404 and Express defaults | 23 of 23 pass (19 unit, 4 integration on PostgreSQL) | `notFound` signature trimmed for lint in the GREEN commit; unused skeleton helper removed in `220216f` | RED `638d5d7`, GREEN `2cdf023`, cleanup `220216f` |
| App shell smoke test (frontend harness) | 1 failed: heading not found | 1 of 1 passes; typecheck, lint and build pass | none | scaffold `9e67b3f`, RED `fc7791d`, GREEN `97b0dc5` |
| **Phase 2: auth** | | | | |
| Register and login schemas (1.1, 1.2) | 19 failed, 8 passed, on values left untrimmed or invalid input accepted | 27 schema tests pass, 46 unit total | none | skeleton `f152064`, RED `dfc2e57`, GREEN `e5ed535` |
| AuthService (1.3 to 1.8) | 12 failed, 1 passed (the passing one guards against a leaky GREEN) | 13 pass, 59 unit total | none | skeleton `59d8be7`, RED `a1e5b9b`, GREEN `7c0dde7` |
| TokenService (1.9) | 16 failed, 5 passed; forged tokens were accepted (skeleton decoded instead of verifying) | 21 pass, 80 unit total | none | skeleton `8b576fe`, RED `85d7e87`, GREEN `8c6224a` |
| authenticate and requireAdmin (1.10, 1.11) | 16 failed, 1 passed | 17 pass, 97 unit total | One User to PublicUser allow-list shared by login, register and middleware; 97 unit tests unchanged | skeleton `96c611f`, RED `2a42225`, GREEN `c4298d2`, refactor `91dffc2` |
| Auth over HTTP (1.12 to 1.16) | 18 failed, 14 passed. The skeleton route returned the raw row, so the password-hash leak test and the admin-creation test failed on their real assertions. The 14 passing compose units that were already GREEN. | 32 integration pass, 133 total | none | skeleton `7cc7209`, RED `4a8dc5d`, GREEN `bdd3915` |
| Auth hardening: rate limit, headers, CORS (added by request, not in T1) | 3 failed: expected 429, received 401, and the headers and CORS assertions | 3 pass, 136 total | none | skeleton `7a05d8d`, RED `eeed39e`, GREEN `39ffaa8` |
| **Phase 3: events** | | | | |
| Event CHECK constraints (2.1) and Restrict foreign keys (2.18) | 7 failed, 7 passed. The 7 failures are the missing CHECKs (the database accepted the row). The 7 passing are well-formedness controls plus the 3 foreign-key tests, which the Phase 1 schema already satisfied. | Migration added; 150 total | A negative total seat count cannot isolate one constraint (PostgreSQL names whichever it evaluates first), so that test was corrected in a new commit | RED `7721b64`, test fix `ba15ff8`, GREEN `780a08a` |
| Event schemas (2.2, 2.7, 2.9) | 63 failed, 21 passed | 84 schema tests pass, 181 unit total | none | skeleton `f6ded4b`, RED `a32ddaf`, GREEN `86463a5` |
| EventService (2.3 to 2.8, listing) | 18 failed, 8 passed | 26 pass, 207 unit total | none | skeleton `9654d55`, RED `8cfcb1f`, GREEN `29a9a11` |
| Events over HTTP (2.10 to 2.17, 2.19) | 68 failed, 0 passed; no skeleton, every request reached the 404 handler. About 5 failed with a TypeError on an undefined body rather than "Received: 404". | 68 pass, 328 total, 97.49% lines. The first GREEN run failed the `%` wildcard search test (Prisma's `contains` does not escape `%` and `_`); the repository was fixed to escape them before this commit. | none | RED `1495b5e`, GREEN `2c21389` |

## Caveats

- Phase 1 only: RED for the unit groups fails because the skeleton throws "Not implemented", not on a value assertion. The failure is real and not an import error, but it is weaker than an assertion mismatch. From Phase 2 the skeletons return wrong but valid values, so RED fails on expected-versus-actual assertions.
- Phase 2: the first TokenService skeleton crashed with a `SyntaxError`; it was replaced before it was committed. Two weak RED tests were rewritten as strict `toMatchObject` assertions at review. These are not separate commits.
- Phase 3 verification, not RED to GREEN: the foreign-key tests (2.18) and the "must accept" controls in group A passed at RED.
- The event HTTP group has no skeleton commit (nothing to stub), so its RED is "route not mounted".
- Not in the Phase 2 and 3 tables: the booking CHECK constraints (3.16, 5.10) arrive with the booking feature.
- Not TDD: the Prisma schema, migration, Jest and ESLint configuration, Docker Compose and the server entry point (`bb65267`) were written as infrastructure. The server was smoke-tested by hand.
- The frontend smoke test checks tooling wiring, not product behaviour.
- History note: the first commit was amended once, locally and before any push, to add `.gitattributes` and preserve the two blank lines before the trailer (`6d7db21` became `71922f6`). No history has been rewritten since.
- `.github/workflows/ci.yml` (`75a5fda`): I have not been shown a GitHub Actions result for any branch, so this log makes no CI claim.

## Prisma spike

See `docs/architecture.md` (`d207717`). It is an experiment, not a TDD cycle.
