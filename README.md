# Omnifood

A single-page website for Omnifood, a (fictional) AI-powered healthy meal subscription. Built as a portfolio project that grows step by step from a static page into a dynamic Node.js + PostgreSQL site.

Current features:

- Express server serving the page, with security headers (helmet, Content Security Policy) and rate limiting
- Responsive layout down to small phones, mobile menu, sticky header, smooth in-page navigation
- Sign-up form that stores every sign-up as a [Brevo](https://www.brevo.com) contact and sends a welcome email with a confirmation button
- Every sign-up is also saved as a `CUSTOMER` user in PostgreSQL; the confirmation link (an HMAC-signed token, 48 hours) sets `confirmed_at`
- PostgreSQL database (Prisma 7) with the site's content: logos, how-it-works steps, diets, recipes, testimonials, gallery, pricing. It is seeded with the current page content, and the home page is rendered from it (logos, steps, diets, recipes, testimonials, gallery, pricing). `src/page/index.html` keeps the same content as a backup that is shown if the database is down or a table is empty. Changes in the database appear within about a minute
- An admin area (`/admin`) to edit the database-backed blocks, upload pictures, manage customers and administrator accounts
- Live on Vercel (Production + Preview) with Prisma Postgres; pictures uploaded there are stored in Vercel Blob
- Ionicons served from this server (`/vendor/ionicons`), no third-party scripts
- Tests with Vitest and supertest; Brevo and the database are replaced by fakes in tests

Stack: Node.js, Express 5, plain JavaScript (ES modules) plus a small TypeScript layer for Prisma (run with `tsx`), PostgreSQL + Prisma 7, hand-written CSS, Brevo REST API.

## Requirements

- Node.js 24 (`engines` and `.nvmrc` say 24.x; 22.12 still runs the project locally but npm prints an engine warning)
- A free Brevo account
- PostgreSQL (local), with an empty database named `omnifood`

## Setup

```powershell
npm install
Copy-Item .env.example .env
```

Fill in `.env`:

| Variable | What it is |
|---|---|
| `PORT` | Port to listen on (default 3000) |
| `BASE_URL` | Address of the site, used in the confirmation link, e.g. `http://localhost:3000`. On Vercel: required for Production (`https://…`, no trailing slash); on a Preview it may stay unset |
| `TOKEN_SECRET` | At least 32 random characters, used to sign confirmation links |
| `BREVO_API_KEY` | Brevo API key |
| `BREVO_LIST_ID` | Id of the Brevo contact list for sign-ups |
| `BREVO_SENDER_EMAIL` | Verified sender address in Brevo |
| `BREVO_SENDER_NAME` | Sender name shown in the inbox, e.g. `Omnifood` |
| `JWT_SECRET` | At least 32 random characters, used to sign admin sign-in tokens (generate it like the token secret) |
| `TRUST_PROXY` | Optional. Number of reverse proxies in front of the server (default 0; Vercel 1). Needed for correct per-visitor rate limits when deployed |
| `DATABASE_URL` | PostgreSQL connection string, e.g. `postgresql://user:password@localhost:5432/omnifood` |
| `DATABASE_URL_POOLED` | Optional. Pooled connection used at runtime when set (hosted databases) |
| `DIRECT_URL` | Optional. Direct connection used for migrations; falls back to `DATABASE_URL` |
| `BLOB_READ_WRITE_TOKEN` | Vercel only (set when a Blob store is connected). Uploaded pictures then go to Vercel Blob; leave empty locally, where they are saved under `public/img/` |

Generate a token secret:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

### Brevo setup

1. **Contact list:** Contacts → Lists → create "Omnifood sign-ups". Its id is `BREVO_LIST_ID`.
2. **Contact attributes:** Contacts → Settings → Contact attributes → add:
   - `HEARD_FROM` (Text)
   - `CONFIRMED` (Boolean)
   - `SIGNUP_DATE` (Date)
   - `CONFIRMED_AT` (Date)

   `FIRSTNAME` and `LASTNAME` exist already.
3. **Sender:** Senders, domains & dedicated IPs → Senders → add and verify your sender address (`BREVO_SENDER_EMAIL`). With a free address such as Gmail, emails may land in spam; verifying your own domain later fixes that without code changes.
4. **API key:** Settings (gear icon) → SMTP & API → API keys & MCP ([app.brevo.com/settings/keys/api](https://app.brevo.com/settings/keys/api)) → Generate API key. If it asks for permissions, allow contacts and transactional email. Copy it straight away: it starts with `xkeysib-` and is shown only once (`BREVO_API_KEY`).

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Start with auto-reload at http://localhost:3000 |
| `npm start` | Start without reload |
| `npm test` | Run the tests |
| `npm run lint` | Run ESLint |
| `npm run typecheck` | Type-check the TypeScript files (`tsc --noEmit`) |
| `npm run db:generate` | Generate the Prisma client into `src/generated/prisma` (also runs on `npm install`) |
| `npm run db:migrate` | Create/apply migrations on the local database (`prisma migrate dev`) |
| `npm run db:seed` | Replace the content tables with the current page content (refuses `NODE_ENV=production`; keeps all users) |
| `npm run build:static` | Copy Ionicons into `public/vendor/` (Vercel build step; not needed locally) |
| `node --env-file-if-exists=.env --import tsx scripts/create-user.js --email you@example.com --name "Your Name"` | Create or update an admin login. Asks for the password at a hidden prompt |

`vercel-build` (used by Vercel) runs `prisma migrate deploy` on Production only, then `build:static`.

First database setup: create an empty database `omnifood`, put its connection string in `.env` as `DATABASE_URL`, then run `npm run db:migrate` and `npm run db:seed`.

## Testing the sign-up for real

Brevo really sends these emails, and too many bounces can get a free account suspended. Use real inboxes you own, for example Gmail aliases: `you+test1@gmail.com`, `you+test2@gmail.com` all arrive in your inbox and appear as separate contacts in Brevo.

1. Sign up on the page. The contact appears in Brevo with `CONFIRMED` = No.
2. Open the welcome email (check the spam folder) and click "Confirm my registration".
3. The site opens with a "Confirm" button. Click it: the contact now shows `CONFIRMED` = Yes and `CONFIRMED_AT`.

Signing up again with a confirmed address sends nothing; an unconfirmed one gets the email again (at most once every 10 minutes and 3 times in 48 hours; Gmail aliases of one inbox count together). When testing several aliases of your own Gmail one after another, restart the server (`Ctrl+C`, then `npm run dev`) to reset these limits: they're kept in memory. The page says "Check your inbox" either way, so a skipped email isn't visible on the page. The site sends at most 200 welcome emails a day in total, below Brevo's free limit of 300.

If the site is opened at `http://127.0.0.1:3000` while `BASE_URL` says `localhost`, sign-ups are refused (403): open it at the `BASE_URL` address. If your Brevo account restricts API access to authorised IP addresses (Security → Authorised IPs), add your computer's IP or every Brevo call fails.

## Project layout

```
public/          static files: css/, img/, js/script.js, admin/ (see below)
src/page/        index.html: the page template and the backup content
src/create-app.js  Express app (createApp), used by the server and the tests
src/server.js    starts the server (on Vercel it exports the app instead)
src/routes/      POST /api/signup, POST /api/confirm
src/lib/         Brevo client, tokens, validation, limits, origin check, users store
src/lib/content.js, blocks.js, render-page.js   load, render and assemble the database-driven page
src/db.ts        Prisma client (PostgreSQL driver adapter)
src/emails/      welcome email
prisma/          schema.prisma, migrations, seed data and seed script
prisma.config.ts Prisma 7 configuration
tests/           Vitest tests
public/admin/    the admin area (/admin): sign-in, dashboard and one editor page per content block
src/admin/       admin API (/api/admin): sign-in, security, block routes, validation, stores, picture uploads, users and customers
scripts/         create-user.js (npm run admin:user), copy-ionicons.js (Vercel build)
vercel.json      Vercel redirects and security headers for files served by its CDN
content.md       content brief for the page
```

## Known limits

- Rate limits (and the sign-up email limits) are kept in memory, so they reset on restart and aren't shared between server instances. On Vercel they are per instance and reset on cold starts. A Redis store was considered and deliberately not added.
- Footer links point nowhere yet.
- The admin area (/admin) edits the eight database-backed blocks only (plus customers and administrator accounts); hero text, headings and footer stay in the HTML. It uses Tailwind from a CDN, so it needs internet access.
- Replaced or removed pictures are never deleted from disk or Blob storage.
- `npm audit` reports high findings in dev/build tooling (the Prisma CLI config and `@vercel/blob`); the offered fixes are breaking downgrades and are not applied.

## Deployment

The site runs on Vercel, deployed through Git only: a branch push creates a Preview, merging a pull request into `main` releases to Production. Production builds run `prisma migrate deploy`; Preview builds never migrate. Each environment has its own database and secrets; the Blob store is shared. Dashboard setup is described in the `vercel-deploy` skill.
