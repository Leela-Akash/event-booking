# Event Booking

A full-stack event ticket booking system: browse and search upcoming events, book seats without ever overselling, cancel, and keep every ticket (with a QR booking reference) in one place. Administrators manage the events. Built for the Incubyte Software Craftsperson Apprentice assessment.

**The problem.** Many people try to book the last seats of an event at the same moment. The system must never sell a seat twice, must refuse a booking cleanly when nothing is left or the event has started, must give seats back when a booking is cancelled, and must keep customers' data separate from each other, with only administrators allowed to change events.

Jump to: [How I approached it](#how-i-approached-it) · [Features](#features) · [Local setup](#local-setup) · [Tests](#tests) · [Screenshots](#screenshots) · [API](#api-overview) · [Design decisions](#important-design-decisions) · [Known issues](#known-issues)

## Live demo

| | |
| --- | --- |
| Frontend | https://event-booking-beryl-theta.vercel.app |
| API | https://event-booking-api-739m.onrender.com |
| Swagger UI | https://event-booking-api-739m.onrender.com/api/docs/ |
| Demo admin | `admin.demo@example.com` / `Demo@Admin2026` (a public throwaway account, demo data only) |

Reviewers can also register their own user (a registered account is always a normal user, never an admin).

Both services run on free tiers: **the first request after a quiet spell can take up to about 50 seconds** while the API and its database wake up. Reload if the first screen shows an error.

## How I approached it

I read the whole brief first, and got an idea of what to build and how to plan it. Then I gave my plan to the AI to see its point of view. I picked the points that were efficient and that real users need, merged my ideas with the AI's, and formed the architecture from that.

The hardest part, I felt, was two people booking the last seat at the same moment. So instead of "check the seats, then update", the booking is one conditional database update that only succeeds if enough seats are left, and I wrote tests that fire many bookings in parallel to prove it never oversells.

I built every feature test-first: a failing test, then the code to pass it, then a refactor, each in its own pull request that I reviewed and merged myself.

I left out payments, refresh tokens and end-to-end browser tests on purpose, to finish the core rules properly within the time. They are what I would add next.

## Features

Each row is a requirement of the brief and where it lives.

| Requirement | What is built |
| --- | --- |
| Sign-up, log-in, and an admin role | `POST /api/auth/register` and `/login`; passwords hashed with bcrypt; a signed JWT (1 hour) in an `Authorization: Bearer` header; roles `USER` and `ADMIN`. Admin-only routes answer 403 to a user and 401 without a token. Sign-in attempts are rate limited. |
| Create, read, update and delete events | Admin-only create, edit, delete and "add seats"; an admin list that includes events that have started. An event with bookings cannot be deleted (409). In the admin screen a started event is read-only, and the API refuses to edit it or add seats to it (409 `EVENT_STARTED`). |
| Search and filter | `GET /api/events/search` by name, venue, category, date range and price range, paginated; only upcoming events are returned. |
| Booking, with an atomic seat check | `POST /api/events/{id}/book` takes 1 to 10 tickets in one conditional database statement, so two people can never take the last seat. A sold-out or started event is a clean 409. |
| Cancel | `POST /api/bookings/{id}/cancel` gives the seats back in the same transaction. Not possible after the event has started. |
| My bookings | `GET /api/bookings/me`; the page groups upcoming and past or cancelled tickets. |
| QR booking reference | Every ticket shows its booking reference (`EB-...`) as text with a copy button and as a QR code, labelled "Booking ref". A cancelled ticket's QR is marked void. |
| Countdown | Each event card and the booking dialog show a live "starts in 15d 6h" countdown. |
| Swagger | OpenAPI document generated from the same zod schemas that validate requests, served as Swagger UI at `/api/docs/`. A test fails if it drifts from the mounted routes, and CI fails if the frontend's generated types drift from it. |
| Seed | `npm run seed` creates the first admin and 12 demo events. It is safe to run again. |

## Tech stack

- **Backend:** Node 22, TypeScript, Express 5, Prisma 7 (with the `pg` adapter) on PostgreSQL 16, zod 4 for validation, JSON Web Tokens and bcryptjs, helmet and express-rate-limit, OpenAPI via `@asteasolutions/zod-to-openapi` and `swagger-ui-express`.
- **Frontend:** React 19, TypeScript, Vite 8, react-router 7, Tailwind CSS 4, `qrcode.react`; API types generated from the OpenAPI document with `openapi-typescript`.
- **Tests:** Jest 30 and supertest against a real PostgreSQL (backend), Vitest 5, Testing Library and MSW (frontend).
- **Hosting:** Neon (database), Render (API), Vercel (frontend). CI is GitHub Actions.

More: [docs/architecture.md](docs/architecture.md) (decisions verified by experiment) · [docs/deploy.md](docs/deploy.md) (deploying to Neon, Render and Vercel) · [docs/tdd-log.md](docs/tdd-log.md) (the RED and GREEN evidence for each feature) · [docs/test-report.md](docs/test-report.md) (the latest full test run).

## Repository structure

```
event-booking/
├── backend/
│   ├── prisma/                schema.prisma and the 3 SQL migrations
│   ├── src/
│   │   ├── app.ts, server.ts, container.ts   the Express app, the entry point, and the wiring
│   │   ├── routes/ controllers/ services/    HTTP, then business rules
│   │   ├── repositories/ (and prisma/)       the only code that talks to the database
│   │   ├── schemas/                          zod request schemas (also feed the OpenAPI document)
│   │   ├── middleware/ errors/ utils/ types/ config/
│   │   ├── openapi/                          builds and exports the OpenAPI document
│   │   ├── seed/                             the admin and demo-event seed
│   │   └── generated/                        the Prisma client (git-ignored, made by prisma generate)
│   └── tests/                 unit/, integration/ (real database) and helpers/
├── frontend/
│   ├── src/                   pages/, components/, services/ (API client), context/, lib/, styles/
│   ├── tests/                 mirrors src/, plus msw/ (mocked API) and contract/ and deploy/ checks
│   ├── scripts/gen-api-types.mjs   regenerates src/services/api-types.ts from the backend
│   └── vercel.json            SPA rewrite and security headers (CSP)
├── docs/                      architecture, deploy, tdd-log, test-report, screenshots/
├── docker/ and docker-compose.yml   local PostgreSQL on port 5433
├── prompts/                   exported AI chats (see below)
├── scripts/verify-ai-trailers.sh    checks that commits carry the AI co-author trailer
├── scripts/redact-prompts.mjs       redacts secrets and personal emails in prompts/
└── .github/workflows/ci.yml   backend, frontend and API-types jobs
```

## Database schema

Three tables, generated from [`backend/prisma/schema.prisma`](backend/prisma/schema.prisma). Money is stored as whole paise (100 paise = ₹1) in integer columns; times are `timestamptz`.

```mermaid
erDiagram
  users {
    string id PK
    string name
    string email UK
    string password_hash
    enum_Role role
    timestamptz created_at
    timestamptz updated_at
  }
  events {
    string id PK
    string code UK
    string name
    string venue
    enum_EventCategory category
    timestamptz starts_at
    int ticket_price_in_paise
    int total_seats
    int seats_available
    timestamptz created_at
    timestamptz updated_at
  }
  bookings {
    string id PK
    string booking_reference UK
    string user_id FK
    string event_id FK
    int tickets
    int unit_price_in_paise
    int total_price_in_paise
    enum_BookingStatus status
    timestamptz booked_at
    timestamptz cancelled_at "nullable"
  }
  users ||--o{ bookings : "makes"
  events ||--o{ bookings : "receives"
```

Enums: `Role` (USER, ADMIN), `EventCategory` (CONCERT, CONFERENCE, SPORTS, THEATRE, FESTIVAL, OTHER), `BookingStatus` (CONFIRMED, CANCELLED).

The database enforces the rules as well as the code, with hand-written CHECK constraints in the migrations: an event has more than 0 seats, `seats_available` is never negative and never above `total_seats`, prices are never negative; a booking has more than 0 tickets, `total_price_in_paise = tickets x unit_price_in_paise`, and `cancelled_at` is set exactly when the status is CANCELLED. Both foreign keys on `bookings` are `ON DELETE RESTRICT`. Indexes: `events(starts_at)`, `events(category, starts_at)`, `bookings(user_id, booked_at DESC)`, `bookings(event_id)`.

## Local setup

You need Node 22, Git, and Docker Desktop (for PostgreSQL). Every command below was run on Windows 11 (PowerShell and Git Bash) against a clean copy of the repository. The bash forms were run in Git Bash; they were not run on macOS or Linux.

**1. Get the code and start the database** (from the repository root). This starts PostgreSQL 16 on port **5433** and creates the `event_booking_dev` and `event_booking_test` databases on first start:

```bash
git clone https://github.com/Leela-Akash/event-booking.git
cd event-booking
docker compose up -d
```

Troubleshooting: if port 5433 or the container name `event-booking-postgres` is already in use, stop the old container or change the port in `docker-compose.yml` and in `DATABASE_URL`.

**2. Backend setup** (from `backend/`):

```bash
cd backend
cp .env.example .env           # PowerShell: Copy-Item .env.example .env
```

Open `backend/.env` and set `JWT_SECRET` (at least 32 characters) to the output of:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Then install, generate the database client, and apply the migrations:

```bash
npm ci
npm run prisma:generate
npm run prisma:deploy          # applies the 3 migrations to DATABASE_URL
```

**3. Seed the first admin and the demo events** (separate from migrations, run once). Choose your own admin email and password (at least 8 characters, with a letter and a digit); they are read from the environment and never printed or stored:

```bash
# bash / zsh
ADMIN_EMAIL=you@example.com ADMIN_PASSWORD='choose-a-password-1' npm run seed
```

```powershell
# PowerShell
$env:ADMIN_EMAIL = 'you@example.com'; $env:ADMIN_PASSWORD = 'choose-a-password-1'; npm run seed
Remove-Item Env:ADMIN_EMAIL, Env:ADMIN_PASSWORD
```

It prints `Admin: created` and `Events: 12 created`. Running it again changes nothing (`Admin: existing`).

**4. Run the backend**, still in `backend/` (API on http://localhost:3000, Swagger UI on http://localhost:3000/api/docs/):

```bash
npm run dev
```

**5. Run the frontend** in a second terminal, starting from the repository root:

```bash
cd frontend
cp .env.example .env           # PowerShell: Copy-Item .env.example .env
npm ci
npm run dev
```

Open the address Vite prints (normally http://localhost:5173) and log in with the admin you seeded, or register a user. The backend only accepts browser calls from the origins in `CORS_ORIGINS` (default `http://localhost:5173`), so if Vite has to use another port, add that origin to `backend/.env`.

To stop the servers, press Ctrl+C in each terminal. The database container keeps running until you stop it in Docker Desktop.

### Environment variables

| Name | Read by | Required | Default / example | Notes |
| --- | --- | --- | --- | --- |
| `DATABASE_URL` | backend, migrations, seed | Yes | `postgresql://postgres:postgres@localhost:5433/event_booking_dev` | In `.env.example` |
| `JWT_SECRET` | backend | Yes, 32+ characters | none (generate it) | Never reuse across environments |
| `NODE_ENV` | backend | No | `development` | `production` turns on trust-proxy for the rate limiter |
| `PORT` | backend | No | `3000` | |
| `JWT_EXPIRES_IN_SECONDS` | backend | No | `3600` | |
| `BCRYPT_ROUNDS` | backend, seed | No | `12` | The seed requires 10 to 14 outside tests |
| `CORS_ORIGINS` | backend | Yes in practice | `http://localhost:5173` | Comma-separated exact origins; empty blocks every browser call |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | seed only | For the seed | none | Set in the shell, never in a file |
| `VITE_API_URL` | frontend (build time) | Yes | `http://localhost:3000` | The API's origin, no trailing slash and **no** `/api` (the client adds it) |

The backend tests read `backend/.env.test` (copy `backend/.env.test.example`); it points at the `event_booking_test` database and the suite refuses to run against any database whose name is not a test one. Where each variable goes in production, and how to generate each, is in [docs/deploy.md](docs/deploy.md).

## Tests

```bash
# Backend (from backend/). Needs the Docker database running.
cp .env.test.example .env.test       # once. PowerShell: Copy-Item .env.test.example .env.test
npm run test:unit                    # no database needed
npm run test:integration             # real PostgreSQL, including the concurrency tests
npm run test:coverage                # everything, with the coverage table
npm run typecheck
npm run lint

# Frontend (from frontend/)
npm test                             # Vitest, once
npm run test:coverage
npm run typecheck
npm run lint
```

Latest full run (2026-12-12, commit `9a21d00`, local Docker database): **1,606 tests, all passing**: backend 675 (35 suites, 96.07% lines) and frontend 931 (49 files, 99.58% lines). Since the previous run, PR #20 added 11 backend tests (editing a started event is a 409) and deleted the unused `ComingSoonPage.tsx`, which is why frontend line coverage rose. The coverage tables, the lowest-covered files, and what the numbers do not prove are in [docs/test-report.md](docs/test-report.md).

Features were built test-first: the failing test is committed before the code that fixes it, and [docs/tdd-log.md](docs/tdd-log.md) records the real RED and GREEN counts for each.

## Screenshots

### From the live site

These were taken on the deployed app (the Vercel frontend talking to the Render API and the Neon database), with the demo events.

| | |
| --- | --- |
| ![The register form with its live password checklist](docs/screenshots/live-01-register.png) | ![The events page with the filter bar and the first event cards](docs/screenshots/live-02-events-grid.png) |
| Register, with the password rules ticking off as you type (from the live site) | The events page: filter bar, countdowns and seats left (from the live site) |
| ![The booking dialog for three tickets](docs/screenshots/live-04-booking-dialog.png) | ![The booking confirmed, with a ticket and QR code](docs/screenshots/live-05-ticket-qr.png) |
| Booking dialog: three tickets and the total (from the live site) | The confirmed ticket, with the QR booking reference (from the live site) |
| ![My bookings, with an upcoming ticket and a Cancel booking button](docs/screenshots/live-06-my-bookings.png) | ![The events page on a phone-sized screen](docs/screenshots/live-03-events-mobile.jpeg) |
| My bookings: the upcoming ticket with its QR code and a Cancel booking button (from the live site) | The events page on a phone-sized screen (from the live site) |
| ![The events page as the administrator, with an Admin link in the header](docs/screenshots/live-07-admin-events.png) | ![The admin events table with Edit, Add seats and Delete](docs/screenshots/live-08-admin-edit.png) |
| The admin view: the same events page, signed in as the administrator, with the extra Admin link (from the live site) | Admin: every event, with Edit, Add seats and Delete (from the live site) |
| ![The Swagger UI documentation of the API](docs/screenshots/live-09-swagger.png) | |
| The API documentation served by the API itself at `/api/docs/` (from the live site) | |

### Edge cases

Taken from local runs during development (the "Check" names in the header are my test accounts).

| | | |
| --- | --- | --- |
| ![The booking dialog refusing a sold-out event](docs/screenshots/frontend-group-d-sold-out-409.jpeg) | ![The admin events table refusing to delete an event that has bookings](docs/screenshots/frontend-group-f-delete-409.jpeg) | ![The events page with the filter bar showing a validation message](docs/screenshots/frontend-group-c-filter-error.jpeg) |
| A sold-out event is refused cleanly (409) | Admin: an event with bookings cannot be deleted (409) | The filter bar shows a validation message instead of calling the API |

More (my bookings, the sold-out card, form controls, alerts, the style guide, a phone-sized layout) are in [docs/screenshots/](docs/screenshots/).

## API overview

All routes are under `/api`. Every error has the same shape: `{ "error": { "code": "...", "message": "...", "details": [{ "field": "...", "message": "..." }] } }`, with `details` present for validation errors (400). The full request and response shapes are in Swagger UI at `/api/docs/` (and the raw document at `/api/docs/openapi.json`).

| Method | Path | Auth | What it does |
| --- | --- | --- | --- |
| GET | `/api/health` | None | Check that the API and its database are up |
| POST | `/api/auth/register` | None | Create an account |
| POST | `/api/auth/login` | None | Log in and receive a token |
| GET | `/api/events` | Bearer token | List upcoming events |
| GET | `/api/events/search` | Bearer token | Search upcoming events |
| POST | `/api/events` | Bearer token, ADMIN | Create an event |
| PUT | `/api/events/{id}` | Bearer token, ADMIN | Update an event |
| DELETE | `/api/events/{id}` | Bearer token, ADMIN | Delete an event (409 if it has bookings) |
| POST | `/api/events/{id}/add-seats` | Bearer token, ADMIN | Add seats to an event |
| GET | `/api/admin/events` | Bearer token, ADMIN | List every event, including ones that have started |
| POST | `/api/events/{id}/book` | Bearer token | Book tickets for an event |
| GET | `/api/bookings/me` | Bearer token | List my bookings |
| POST | `/api/bookings/{id}/cancel` | Bearer token | Cancel my booking |

## Important design decisions

- **Booking and cancelling are single conditional statements, not read-then-write.** Booking runs `UPDATE events SET seats_available = seats_available - n WHERE id = ? AND seats_available >= n AND starts_at > now()` (Prisma's `updateMany`) and checks that exactly one row changed; cancelling does the same for `status = CONFIRMED`. Two buyers of the last seat cannot both win, and of several simultaneous cancels exactly one restores the seats. Everything happens in one transaction, so a failure puts the seats back. [docs/architecture.md](docs/architecture.md) records the experiment that confirmed Prisma sends this as one SQL statement, and the concurrency tests fire parallel requests at it.
- **The price is a snapshot.** A booking stores `unit_price_in_paise` and the total when it is made, so editing an event's price later never changes what an existing booking cost. A database CHECK keeps total = tickets x unit price.
- **Someone else's booking is a 404, not a 403.** A 403 would confirm that the booking exists. Asking to cancel a booking that is not yours answers exactly as a booking that does not exist does.
- **An event with bookings cannot be deleted.** The API answers 409 `EVENT_HAS_BOOKINGS`, and the database backs it with `ON DELETE RESTRICT`, so a booking can never be orphaned or its history lost. A user who has bookings cannot be removed from the database either.
- **Seat and size caps keep numbers inside what the database holds.** At most 10 tickets per booking (a business assumption of this project, not part of the brief), 1,000,000 seats per event, a ticket price of at most ₹100,000, and a price filter of at most 2,147,483,647 paise (the largest 32-bit integer). Anything above is a 400 `VALIDATION_ERROR`, never a 500.
- **Merge commits only.** Changes reach `main` as pull requests merged with a merge commit (not squashed or rebased), so each branch's history (the failing test first, then the fix) stays readable. `scripts/verify-ai-trailers.sh` checks that every commit carries the AI co-author trailer.
- **The QR code is a booking reference, not an entry pass.** It encodes only the booking reference (`EB-...`), labelled "Booking ref", and nothing signs it. It lets staff look a booking up; it is not a secret and proves nothing by itself. A real door scanner would need to check the reference against the server and mark it used, which is out of scope here.
- **The API is the single source of truth for its contract.** The zod schemas validate requests, build the OpenAPI document, and (through generated types) type the frontend, so the three cannot disagree without a test or CI failing.

## Known issues

- **`npm audit` reports 3 high-severity findings in the backend, all through one chain:** `prisma` → `@prisma/config` → `effect` (a ReDoS in `Schema.TemplateLiteral`, affecting `effect` up to 3.22.0). Checked on 2026-12-12: 7.10.1 is the newest stable Prisma 7.x, and its `@prisma/config` pins `effect` at exactly 3.20.0, so no 7.x release moves it past the fixed version. The only newer Prisma builds are `7.11.0-dev.*` and `8.0.0-rc.*`, which were not adopted. The code that is affected sits in Prisma's own command-line configuration loader, which reads this project's `prisma.config.ts`. It runs only in the build and migration commands, never inside the running server and never on a request, so nothing from a user reaches it. Upgrade as soon as a stable Prisma 7.x (or 8.x) depends on `effect` 3.22.1 or later, then run the full backend suite.
- **The sign-in token is kept in `localStorage`** (the usual trade-off for a single-page app without a cookie-setting backend), so a cross-site-scripting bug would expose it. The frontend renders no HTML from the API (no `dangerouslySetInnerHTML`), and the deployed site sends a strict Content-Security-Policy from `frontend/vercel.json` (`script-src 'self'`, no inline script, no `eval`, network calls only to the site and the API) so an injected script would not run. That header applies only on Vercel, not on the local dev server. The reasoning is in [docs/architecture.md](docs/architecture.md).
- **Logging out only clears the browser.** There is no logout endpoint and no token blacklist, so a token that was copied before logging out stays valid until it expires (1 hour).
- **`GET /api/bookings/me` is not paginated.** It returns all of the caller's bookings at once; fine for a demo, but it would need `page` and `pageSize` like the event lists for a heavy user.
- **The seed cannot rotate the admin password.** If the admin already exists it is left exactly as it is, by design, so a re-run can never change or lock out an admin. Changing that password needs a feature that does not exist yet.
- **Free-tier cold starts.** The first request after a quiet spell can take up to about 50 seconds (Render wakes the API and Neon wakes the database).

## My AI Usage

**Tools I used**
- **Claude Code** (Sonnet 5.5) with the **ecc plugin**: its Fact-Forcing Gate hooks made the AI explain what it was about to change before editing a file, its reviewer agents checked the code, and Chrome DevTools let it test the app in a real browser.
- **Claude (chat)** as my reviewer and mentor: I discussed every plan and pull request there before deciding.
- **ChatGPT** for some prompting help and for clarifying parts of the brief at the start.

**How I worked with AI**
I have been using AI tools for about three years, and my habit is simple: I share my complete idea, my thoughts and what I feel about the approach, read what the AI says, and then I make the final decision. AI can write almost all the code, but the ideas, what to build and what not to build, and which way is more efficient still come from a human. Choosing ecc and its reviewers, and insisting on strict test-first development, was my decision.

**Examples of what AI helped with**
Booking seats in one atomic database statement so two people can never get the last seat, the concurrency tests, the railway-ticket design, the Swagger docs with generated frontend types, and the deployment on Neon, Render and Vercel.

**Decisions I made**
Returning 404 instead of 403 for other people's bookings, capping seats at 1,000,000, blocking deletion of events that have bookings, merge commits only, and showing the QR as a "Booking ref" rather than an entry pass.

**How I checked the AI's work**
Every feature started with a failing test committed before the code (1,606 tests now). CI checks types and API drift, I read every pull request before merging it myself, and I tested the live site by hand after deploying.

**Mistakes I caught**
The AI broke the co-author trailers once, amended a commit without asking me, wrote a concurrency test too weak to catch a real bug, and missed that the API still allowed editing an event that had started. Review and tests caught all of these.

**Safety**
I never share data blindly. Before pasting anything into an AI chat I check it is safe: no API keys, passwords or database URLs. Secrets went only into the hosting dashboards.

**Impact and what I learned**
AI made me much faster, but the quality came from the rules I set and from checking its work, not from the AI alone. AI is a strong partner when a human stays in charge.

_I wrote these points myself and used Claude to tidy the wording; that conversation is in `prompts/claude-chat/`._

## The `prompts/` folder

`prompts/` holds every AI chat used to build this project (ChatGPT, Claude chat and Claude Code, one folder each), exported unedited. The only changes made to them are redactions: secrets (passwords, login tokens, keys) were replaced with `[REDACTED]`, and personal email addresses with `[REDACTED-EMAIL]`.

- `prompts/claude-code/` has the readable `.txt` exports of the Claude Code sessions.
- `prompts/claude-code/raw/` holds the full Claude Code transcripts (`.jsonl`, one per session, plus the transcripts of the subagents each session started), exactly as Claude Code wrote them apart from those redactions.
- `scripts/redact-prompts.mjs` is the script that does the redacting. `node scripts/redact-prompts.mjs scan` counts what it would redact (it never prints a value) and `apply` redacts it. It leaves example addresses and file paths alone.

The ChatGPT planning chat is also available as a share link: https://chatgpt.com/share/6b1d91fb-f1f4-83ec-8fa2-623078221ef3

The Claude chat app only saves the messages loaded on screen, so the thread was saved in 3 overlapping parts (`part1` to `part3` in `prompts/claude-chat/`). After the last saves, the chats continued only briefly about submission steps.
