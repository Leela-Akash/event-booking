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
