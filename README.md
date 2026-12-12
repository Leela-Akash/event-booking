# Event Booking

Event Ticket Booking System built for the Incubyte Software Craftsperson Apprentice assessment.

> Work in progress. The full README (setup, architecture, test report, **My AI Usage**) is completed in the final phase.

## Business assumptions

- A single booking is limited to **10 tickets**. This cap is a business assumption made by this project, not part of the assessment brief. It also keeps `totalPriceInPaise` safely inside a 32-bit integer.

## Known issues

- **`npm audit` reports 3 high-severity findings in the backend, all through one chain:** `prisma` → `@prisma/config` → `effect` (a ReDoS in `Schema.TemplateLiteral`, affecting `effect` up to 3.22.0). Checked on 2026-12-12: 7.10.1 is the newest stable Prisma 7.x, and its `@prisma/config` pins `effect` at exactly 3.20.0, so no 7.x release moves it past the fixed version. The only newer Prisma builds are `7.11.0-dev.*` and `8.0.0-rc.*`, which were not adopted. The code that is affected sits in Prisma's own configuration loader, which reads this project's `prisma.config.ts` and not a request. Nothing from a user reaches it. Upgrade as soon as a stable Prisma 7.x (or 8.x) depends on `effect` 3.22.1 or later, then run the full backend suite.
- The sign-in token is kept in `localStorage` (the usual trade-off for a single-page app without a cookie-setting backend), so a cross-site-scripting bug would expose it. The frontend renders no HTML from the API (no `dangerouslySetInnerHTML`), but a script that did run would still see the token. The deployed site therefore sends a strict Content-Security-Policy (`script-src 'self'`, no inline script, no `eval`, network calls only to the site and the API) from `frontend/vercel.json`; it only applies on Vercel, so the local dev server does not send it. How to deploy the whole system (Neon, Render, Vercel) step by step: [docs/deploy.md](docs/deploy.md).
