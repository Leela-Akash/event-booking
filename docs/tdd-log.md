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
- `.github/workflows/ci.yml` (`75a5fda`): CI was green on PRs #1 to #4 (4 checks each), #6 and #7, as reported by the repository owner from GitHub. I did not see those runs myself. PR #5 is the pull request for this log's Phase 2 and 3 update and is not recorded as green here.

## Prisma spike

See `docs/architecture.md` (`d207717`). It is an experiment, not a TDD cycle.

## Phase 4: booking and concurrency (T3, T4)

Counts are the "failed / passed" totals recorded in each commit message. Phase 4 is appended here as its own section so it does not depend on the Phase 2 and 3 rows, which are on `docs/tdd-log-phases-2-3`.

| Feature | RED evidence | GREEN evidence | REFACTOR evidence | Related commits |
|---|---|---|---|---|
| Booking CHECK constraints (3.16, 5.10) | 8 failed, 5 passed. The failures are the missing CHECKs: the database accepted rows it should refuse. The 5 passing tests are well-formedness controls. | 13 constraint tests pass, 341 in total | none | RED `12bfacc`, GREEN `a4266e2` |
| Booking quantity schema and reference (3.1, 3.2) | 18 failed, 22 passed, on wrong values against the skeletons. The passing tests guard against an over-strict GREEN. | 40 tests pass, 247 unit in total | none | skeleton `084d16c`, RED `60506f8`, GREEN `020b2c3` |
| BookingService (3.3 to 3.5) | 17 failed, 6 passed, on wrong values against the skeleton. Includes the boundary test added at review: booking exactly the seats left succeeds and leaves 0, and one more is refused. | 270 unit in total pass | none | skeleton `66a4d2a`, RED `69dba7a`, GREEN `b24bc61` |
| Booking over HTTP (3.6 to 3.15) | 32 failed, 1 passed. No skeleton (nothing to stub), so every request reached the 404 handler: expected 201, received 404. 5 of the failures were a `TypeError` on an undefined body instead of "Received: 404". The two no-leak tests first passed vacuously against a 404 body and were rewritten before the commit to assert the real response exists. | 437 tests pass in total, 97.51% lines | none | RED `ff20b79`, GREEN `e90a867` |
| Concurrent booking (4.2 to 4.4, overlap proof, rollback) | Not RED to GREEN: verification tests that passed on first run, because the atomic `reserveSeats` already existed. See the negative control below. | 6 of 6 pass, and 6 of 6 on five repeat runs. Full suite 443 pass. | none | tests `80415ae` |

### Negative control for the concurrency tests

To show the tests can fail, `reserveSeats` was temporarily replaced by read, check in code, write an absolute value (`seatsAvailable = read - n`), with no artificial delay. Result: **5 failed, 1 passed**. The change was reverted by editing the file back and was never committed; `git diff` on `src` was empty afterwards and the full suite passed again.

| Test | Correct implementation | Read-then-write implementation |
|---|---|---|
| 4.2 last seat, two buyers | statuses `[201, 409]` | `[201, 201]` |
| 4.3, 25 buyers on 10 seats | 10 sold, 15 refused | 25 of 25 sold |
| 4.4, 4 buyers of 2 tickets on 5 seats | 2 sold, 1 seat left | 4 sold |
| Mixed quantities on 20 seats (invariant) | `seatsAvailable = totalSeats - confirmed tickets` | 55 tickets sold, `seatsAvailable` 15 where the invariant requires -35 |
| Overlap proof (6 buyers, row locked) | 6 bookings, 0 seats left | 6 bookings, 5 seats left (the lost update) |
| Rollback after a reference collision | passes | passes, as expected: it checks the transaction, not the lock |

### Phase 4 caveats

- The concurrency tests are verification, not a RED to GREEN cycle. The negative control is the evidence that they can fail.
- The `pg` pool defaults to 10 connections, so at most 10 requests reach the database at once. The 25-buyer test queues the rest in the pool. The overlap proof uses 6 requests, below that limit, and confirms through `pg_stat_activity` that all 6 waited on the row lock together.
- The GREEN commit message for BookingService (`b24bc61`) says 21 service tests; the file has 23 after the boundary tests were added, and the 270 unit total is correct. History was not rewritten.
