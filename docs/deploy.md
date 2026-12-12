# Deploying: Neon (database), Render (API), Vercel (website)

This is the exact order to follow. Everything in `<angle brackets>` is a value you fill in. **No real
connection string or secret belongs in this repository, in a commit, or in a chat.** Put them only in
the Render and Vercel dashboards, and (for the two laptop steps) in your shell.

```
browser ──► Vercel (frontend/dist, static)  ──fetch──►  Render (backend, Express)  ──►  Neon (Postgres)
                  CSP connect-src allows only this API         CORS allows only the Vercel site
```

## 1. Every environment variable

### Backend

| Name | Where it goes | Required? | Example, or how to get it |
| --- | --- | --- | --- |
| `DATABASE_URL` | Render (pooled string); your laptop shell for steps 3 and 4 (direct string) | **Yes.** The server refuses to start without it, and `prisma generate` at build time fails without it | From Neon, see step 2. Looks like `postgresql://<user>:<password>@<host>/<db>?sslmode=require`. Never commit it |
| `JWT_SECRET` | Render | **Yes**, at least 32 characters | Generate: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` (96 hex characters). Generate a new one for production, never reuse the dev one. Changing it later signs everyone out |
| `CORS_ORIGINS` | Render | **Yes in practice.** Empty means every browser call from the site is blocked | The exact origin of your Vercel site, for example `https://<project>.vercel.app`. No path, no trailing slash. Several origins: comma-separated |
| `NODE_ENV` | Render | Set it to `production` (Render usually sets it for Node services, but set it so it is explicit) | `production`. It turns on trust-proxy, so the sign-in rate limit counts real clients and not Render's proxy |
| `NODE_VERSION` | Render | Recommended | `22` (CI runs Node 22; `engines` in `backend/package.json` says `22.x` too) |
| `PORT` | Render | **No: do not set it.** Render supplies it and the server reads it | (Render uses 10000) |
| `JWT_EXPIRES_IN_SECONDS` | Render | No, default `3600` | `3600` |
| `BCRYPT_ROUNDS` | Render | No, default `12`. Do not lower it in production | `12` |
| `ADMIN_EMAIL` | **Laptop shell only**, for the seed in step 4 | Only for the seed | Your admin's email |
| `ADMIN_PASSWORD` | **Laptop shell only**, for the seed in step 4 | Only for the seed. At least 8 characters, with a letter and a digit, at most 72 bytes | Generate: `node -e "console.log(require('crypto').randomBytes(16).toString('hex'))"` and save it in your password manager. Never put it on Render |

### Frontend

| Name | Where it goes | Required? | Example, or how to get it |
| --- | --- | --- | --- |
| `VITE_API_URL` | Vercel (Environment Variables, for Production) | **Yes.** It is baked into the build, so changing it needs a redeploy. If it is missing the site calls its own address and every API call fails | `https://<service>.onrender.com`, with no trailing slash. It must be the same origin you put in `vercel.json` (step 6) |

Nothing else is read.

## 2. Neon (Postgres)

1. Create a project. Pick the region closest to the Render region you will use (a nearby pair keeps
   every request fast), and Postgres 16 or newer.
2. In **Connect**, copy **two** connection strings and keep them in your password manager:
   - **Pooled** (the host contains `-pooler`): this is the `DATABASE_URL` for **Render**.
   - **Direct** (no `-pooler`): this is for **migrations and the seed from your laptop**. Prisma's
     migrator takes a lock that a pooler can drop, so use the direct one for it.
3. Both must end in `?sslmode=require`. Do not paste either into a file in this repository
   (`backend/.env` is ignored by git, but do not put the production string there anyway).

## 3. Migrations, from your laptop

Run them before the first deploy and again after any release that adds a migration. They are **not**
run at startup.

Keep the string out of your shell history first (PowerShell):

```powershell
Set-PSReadLineOption -HistorySaveStyle SaveNothing      # this window only
cd backend
$env:DATABASE_URL = '<paste the DIRECT Neon connection string>'
([uri]$env:DATABASE_URL).Host     # prints only the host: it must be your Neon host, not localhost
npx prisma migrate deploy
```

(bash: `read -rs DATABASE_URL; export DATABASE_URL`, then `npx prisma migrate deploy`.)

Expected: the migrations listed in `backend/prisma/migrations` are applied, then "All migrations
have been successfully applied". A variable set in the shell wins over `backend/.env`, so a leftover
dev `.env` cannot redirect this. Close the shell or run `Remove-Item Env:DATABASE_URL` when you are
done.

## 4. First admin and demo events, from your laptop

In the same shell (so `DATABASE_URL` is still the direct Neon string):

```powershell
$env:ADMIN_EMAIL = '<your admin email>'
$env:ADMIN_PASSWORD = '<generated password>'
npm run seed
Remove-Item Env:ADMIN_EMAIL, Env:ADMIN_PASSWORD, Env:DATABASE_URL
```

The seed creates the admin and the demo events in one transaction. It is safe to run again: what
exists is left as it is. It never prints the password. If you do not want the demo events in
production, delete them from the admin page afterwards.

## 5. Render (the API)

Create a **Web Service** from the GitHub repository and set:

| Setting | Value |
| --- | --- |
| Root Directory | `backend` |
| Runtime | Node |
| Build Command | `npm ci --include=dev && npm run prisma:generate && npm run build` |
| Start Command | `npm start` (which runs `node dist/server.js`) |
| Health Check Path | `/api/health` |
| Environment | the backend variables above: `DATABASE_URL` (pooled), `JWT_SECRET`, `CORS_ORIGINS`, `NODE_ENV=production`, `NODE_VERSION=22` |

Why the build command is spelled out (all of it was run, in this order, in a clean copy of the repo):

- `npm ci --include=dev`: the TypeScript compiler needs the `@types/*` packages, which are
  dev-dependencies. Render sets `NODE_ENV=production`, and a plain `npm ci` then skips them and the
  build fails with "Could not find a declaration file".
- `npm run prisma:generate`: the Prisma client is generated into `backend/src/generated`, which git
  ignores, so it **must** be generated at build time or `tsc` cannot compile. It needs `DATABASE_URL`
  to be set while it runs (Prisma's config reads it), which Render provides to the build.
- `npm run build`: `tsc -p tsconfig.build.json`, which writes `dist/`.
- Migrations are deliberately not in either command (step 3).

`/api/health` answers `200 {"status":"ok"}` when the database answers and `503` when it does not,
so Render only sends traffic to an instance that can reach Neon.

Free-tier notes: a free web service sleeps when idle and takes a while to wake, and a free Neon
database also suspends when idle, so the first request after a quiet spell can be slow or time out
once. Reload and it works.

Copy the service URL (`https://<service>.onrender.com`) for the next step.

## 6. Vercel (the website)

1. **Edit `frontend/vercel.json`** and replace the placeholder `https://YOUR-API-NAME.onrender.com` in
   `connect-src` with your Render URL (origin only: `https://`, the host, nothing after it). Commit
   and push. This must happen **before the deploy**, or the browser's Content-Security-Policy blocks
   every call to the API. Check nothing is left:

   ```bash
   grep -n "YOUR-API-NAME" frontend/vercel.json   # must print nothing
   ```

   `npm test` in `frontend` fails if the policy is loosened or has more than one API origin.
2. Import the repository in Vercel. **Root Directory:** `frontend`. Framework: Vite (`vercel.json`
   already says so). Build command `npm run build` and output `dist` are the defaults. Node 22 comes
   from `engines` in `frontend/package.json`.
3. Add the environment variable `VITE_API_URL` = your Render URL (no trailing slash), for
   **Production**. Deploy.
4. Go back to Render and set `CORS_ORIGINS` to the Vercel production origin
   (`https://<project>.vercel.app`, or your custom domain). Render redeploys.

`vercel.json` also sends every page path to `index.html` (so a refresh on `/bookings` works, but a
missing `/assets/` file stays a 404), and sets the security headers: a Content-Security-Policy that
allows scripts, styles and fonts from the site itself only (no inline script, no `eval`) and network
calls to the site and your one API; `X-Frame-Options: DENY` and `frame-ancestors 'none'`; `nosniff`;
a strict referrer policy; HSTS; a permissions policy that turns off camera, microphone, location and
payment; and a year-long cache for the hashed files in `/assets/`.

**Preview deployments** have their own addresses, so the API's `CORS_ORIGINS` will reject them. That
is intended: test on the production URL, or add a specific preview origin on purpose.

## 7. Check it end to end

1. `curl https://<service>.onrender.com/api/health` gives `{"status":"ok"}`.
2. Open `https://<project>.vercel.app/bookings` directly (a deep link). You should land on the log-in
   page, not a 404.
3. Register, then confirm the events page loads. Open the browser console: it should show **no**
   "Content Security Policy" or CORS errors.
4. Log in as the admin and check the admin page. Book a ticket, check the QR ticket shows, cancel it.

If something fails:

| Symptom | Cause |
| --- | --- |
| Console: "violates the following Content Security Policy directive: connect-src" | The origin in `vercel.json` is still the placeholder, or it differs from `VITE_API_URL` |
| Console: CORS error, no `Access-Control-Allow-Origin` | `CORS_ORIGINS` on Render does not exactly equal the site's origin (scheme, host, no trailing slash) |
| Every API call goes to the Vercel site and returns the app's HTML | `VITE_API_URL` was missing at build time: set it and redeploy |
| Render build: "Could not find a declaration file for module" | The build command lacks `--include=dev` |
| Render build: "Cannot resolve environment variable: DATABASE_URL" | `DATABASE_URL` is not set on the service |
| `/api/health` is 503 | The database is unreachable: check `DATABASE_URL` and that the Neon project is awake |
| Everyone is suddenly logged out | `JWT_SECRET` changed |

## 8. What was checked here, and what was not

Checked on a laptop, with no real secret involved:

- A clean copy of the committed backend, built with the Render commands above under
  `NODE_ENV=production`, compiled, and `node dist/server.js` started on a local Postgres. It listened
  on `PORT`, `/api/health` answered 200, and CORS allowed only the configured origin.
- In the same clean copy, an install that leaves out dev-dependencies (what `NODE_ENV=production`
  gives a plain `npm ci`) failed the build on missing `@types/*`, and `prisma generate` failed
  without `DATABASE_URL`.
- The production build of the frontend, served with the headers and rewrite taken from
  `frontend/vercel.json` (the placeholder swapped for the local API): the deep link loaded, register,
  log-in and events search worked across origins, fonts and styles loaded, and the console had no
  Content-Security-Policy violation. A fetch to another origin and an injected inline script were
  both blocked, which shows the policy is enforced.

Not checked, because it needs the real services: Neon's TLS and pooled connection, Render's proxy
and health check, Vercel itself applying `vercel.json`, and a booking with its QR ticket under the
policy (the QR is drawn as SVG, which the policy allows, but no event existed to book in the local
check).
