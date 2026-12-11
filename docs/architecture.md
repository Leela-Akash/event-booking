# Architecture notes

> Living document. The full schema, relationship and transaction write-up is completed in the final phase.
> This file currently records decisions verified by experiment.

## Spike: does Prisma's `updateMany` stay atomic with a relation filter?

**Question.** Atomic cancellation needs a conditional `CONFIRMED -> CANCELLED` update that also checks
`event.startsAt > now`. I suspected Prisma might implement an `updateMany` with a relation filter as
`SELECT ids` followed by `UPDATE ... WHERE id IN (...)`. That would allow two concurrent cancellations
to both pass the status check and both restore seats.

**Method.** Run both statements against the dev database with query logging
(Prisma 7.10.1, `@prisma/adapter-pg`, PostgreSQL 16).

**Result (the suspicion was wrong for this version).**

Relation filter in `booking.updateMany` is emitted as one statement:

```sql
UPDATE "public"."bookings" SET "status" = CAST($1::text AS "public"."BookingStatus"), "cancelled_at" = $2
WHERE ("public"."bookings"."id" = $3 AND "public"."bookings"."user_id" = $4
  AND "public"."bookings"."status" = CAST($5::text AS "public"."BookingStatus")
  AND EXISTS(SELECT "t0"."id" FROM "public"."events" AS "t0"
             WHERE ("t0"."starts_at" > $6 AND ("public"."bookings"."event_id") = ("t0"."id") AND "t0"."id" IS NOT NULL)))
```

Scalar-only conditional decrement in `event.updateMany` is also one statement:

```sql
UPDATE "public"."events" SET "seats_available" = ("public"."events"."seats_available" - $1), "updated_at" = $2
WHERE ("public"."events"."id" = $3 AND "public"."events"."seats_available" >= $4 AND "public"."events"."starts_at" > $5)
```

**Decision.** Cancellation uses Prisma's `updateMany` with the relation filter (Decision 9's preferred path),
not raw SQL. The status and event-start checks happen in a single atomic `UPDATE`. Because `updateMany`
returns only a count, the booking's `eventId` and `tickets` (immutable columns) are read first and used
to restore seats only when the update changed exactly one row.

**Guard against regression.** This behaviour is an implementation detail of Prisma's query engine, so the
concurrent-cancellation integration test (5.9) must keep passing after any Prisma upgrade.

## Frontend session: where the token lives, and what that costs

**Decision.** After login the API returns a JWT valid for one hour. The frontend keeps `{ token, user, expiresAt }` as JSON in `localStorage` under one key, `event-booking.session`, and sends the token as `Authorization: Bearer <token>`. `expiresAt` is the login time plus the `expiresIn` the API sent, so the frontend never decodes the JWT.

**The trade-off.** Any script running on the page can read `localStorage`, so a cross-site-scripting (XSS) bug would let an attacker take a token. The alternative, an `httpOnly` cookie, hides the token from scripts, but it needs CSRF protection and `SameSite=None; Secure` cookies because the frontend (Vercel) and the API (Render) are on different sites. Browsers that block third-party cookies break that setup, so the sign-in would fail for those users. For this project the localStorage risk is the smaller one, and it is reduced rather than removed:

- no `dangerouslySetInnerHTML` anywhere; React escapes everything it renders;
- a Content-Security-Policy header on the Vercel deployment (`script-src 'self'`);
- a one-hour token life, so a stolen token stops working on its own;
- the API re-reads the user and role from the database on every request, so a token cannot raise its own role, and a deleted user is refused at once.

**What the frontend does with the session** (all covered by the tests in `frontend/tests`):

- On load, a stored session that is damaged, wrongly shaped or expired is dropped and removed from storage.
- A timer signs the user out the moment `expiresAt` passes, and the login page can say the session expired.
- On **any 401** the client ends the session the request was sent with: it clears the stored session and tells the app, once, even when several requests fail together, and the guards send the user to login. If that session was already replaced (the user logged in again, here or in another tab, while the request was in flight), the late 401 leaves the newer session alone. A failed login is also a 401 (`INVALID_CREDENTIALS`), but there is no session to end, so it shows the inline wrong-password error and never an "expired" message.
- Other statuses (403, 404, 409, 429, 500) never clear the session.
- Another tab logging in or out is followed through the `storage` event.
- Logging out only clears the browser. The JWT is stateless, so it is not revoked on the server and simply expires.
- The role kept in the session decides only which links and pages the UI shows. The API checks the role itself on every request, so the guards are a convenience, not a security boundary.
