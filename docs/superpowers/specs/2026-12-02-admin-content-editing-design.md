# Admin content editing: design

Date: 2026-12-02. Status: draft, waiting for Chris's approval. Steps 1-3 are done (server + sign-up, database, page rendered from the database).

## Intent

Chris wants to (1) update the site's content himself without touching HTML or SQL, and (2) show the admin area to potential customers as a sample of what he builds. So it must look and behave like a real product, and a customer must be able to try it without being able to damage the live page.

## Goals

- An admin area under `/admin` in the same Express app (one app, one deployment).
- Password sign-in for staff; the content editors for the eight database-backed blocks (the page's `db:` marker pairs): `features` (logos), `how_it_works` (steps), `diet_types`, `recipes` (with their diet tags), `testimonials` (text, shown flag, and the customer's name and photo), `testimonials_images` (the 12-photo gallery, a standalone list), `pricing` (plans) and `pricing_features` (the feature list shown under the plans, a standalone list).
- Add, edit, delete and reorder (`sort_order`) in every block.
- A read-only demo login for customers (new role `VIEWER`): it can browse and open forms, the server refuses every change.
- A change is visible on the public page right after saving (cache is cleared on save), not up to a minute later.
- The public page keeps its guarantee: a database or admin problem never produces an error for visitors; the HTML backup stays the fallback.

## Non-goals

- Editing the hero text, section headings, the "5,000+ recipes" heading, the six hero photos, the sign-up form or the footer (Chris decided: excluded; they stay in the HTML).
- Image upload (Vercel has no persistent disk; do it with Blob storage in the deployment step). Images are chosen from files already in `public/img` or entered as a validated relative path.
- Editing customer sign-ups/users beyond what the sign-in needs, a dashboard with statistics, deployment, git, Node upgrade.

## Anti-goals

- A demo user who can change the public page, or an admin API reachable without a valid session, role and CSRF token.
- Breaking the golden test that the seed content renders like the HTML backup, or the strict CSP of the public page.
- Pulling Zod, TypeScript for app code, or a framework into the app.

## Constraints

- Omnifood's rules: plain JavaScript ES modules for app code (TypeScript only in the Prisma layer), hand-written validation, no Zod, no Vue. **One exception, decided by Chris: the admin pages use Tailwind** (Play CDN, same inline `brand` indigo config as the Admin Panel Sample boilerplate). Record this in `CLAUDE.md`.
- The public page's CSP stays as is. `/admin` (pages and `/api/admin`) gets its own, separate policy: it additionally allows `https://cdn.tailwindcss.com` for scripts and keeps `'unsafe-inline'` styles (Tailwind injects them). Admin scripts live in files (`public/admin/js/*.js`), no inline scripts, so `'unsafe-inline'` is not allowed for scripts. Check at build time whether the Play CDN works under that policy; if it does not, say so before widening anything.
- Chris's global security rules apply: argon2id passwords, JWT in httpOnly cookies, rotating hashed refresh tokens, CSRF (double-submit token plus Origin/Sec-Fetch-Site check on state-changing requests), rate limits on auth, every admin route checks authentication and role, input validated on the server, only allowlisted fields reach Prisma, output escaped.
- Never read `.env`. New variable names go into `.env.example`; Chris fills `.env`. Any `prisma migrate` / `prisma db` command, including the seed, needs Chris's explicit yes first.
- In-memory rate limits stay in memory (documented limit; Redis comes with deployment).
- Node 22.12 locally; `@node-rs/argon2` (the `argon2` package needs build tools that are not installed), same as the Admin Panel Sample.

## Approaches considered

1. **Separate admin app from the boilerplate sharing the database.** Reuses reviewed code as is, but two apps, two deployments, a schema that has to be kept in sync. Chris rejected it: he wants one app.
2. **Admin inside Omnifood, built by hand in Omnifood's own style (no Tailwind).** One app, but all admin UI is new CSS work and does not look like his boilerplate.
3. **Admin inside Omnifood under `/admin`, porting the boilerplate's auth design and page layout, with Tailwind on `/admin` only (chosen, by Chris).** One app; the sign-in design and the admin look come from the boilerplate; the public page stays on hand-written CSS and a strict CSP.

Auth and the demo role: porting the boilerplate's sign-in (rather than a simpler shared password) was chosen because the same flow is what Chris shows customers and it is already reviewed. Read-only enforced in the server (VIEWER may only `GET`), not just hidden buttons.

## Design

### Auth (ported from the Admin Panel Sample, in plain JS)

- Reference implementation: `C:\Claude Code\Admin Panel Sample\src\auth\` (`routes.ts`, `tokens.ts`, `middleware.ts`) and `src/lib/security.ts` (CSRF, limiters). Port the behaviour, do not import across projects.
- `POST /api/admin/auth/login` (email, password, remember-me): only active users with role ADMIN or VIEWER and a password hash; same error for every failure; always runs an argon2 verify (dummy hash for unknown emails). `refresh` (rotation; reuse of a revoked token revokes all of that user's tokens), `logout`, `me`.
- Access token: HS256 JWT, 15 min, cookie `access_token`; refresh token: 32 random bytes stored as SHA-256 in a new `refresh_tokens` table, cookie path `/api/admin/auth`, 7 days (30 with remember-me). httpOnly, SameSite=Lax, Secure in production. New env: `JWT_SECRET` (>= 32 chars). `requireAuth` re-loads the user from the database on every request so deactivation and role changes apply at once; `requireAdmin` (ADMIN only) for every non-GET route; `requireStaff` (ADMIN or VIEWER) for GET routes.
- CSRF applies to `/api/admin` (and the public `/api/signup` and `/api/confirm` keep their Origin check unchanged). The admin pages read the CSRF cookie and send it as a header through one shared `apiFetch` helper (port of `auth.js`).
- Users: `users.role` gets a third value `VIEWER`. The admin user (`cvasdaris@gmail.com`) gets its password set by Chris through a small script (`scripts/create-admin-user.js`: email, name, role, password read from a prompt, never from arguments or logs; creates or updates a user with argon2id). Chris uses the same script to create the demo VIEWER. *My call: a script instead of SQL, because the hash must be argon2id.*

### Database changes (two migrations, each needs Chris's yes)

- `users.role` enum: add `VIEWER`.
- New table `refresh_tokens` (id, user_id -> users, token_hash unique, expires_at, revoked_at, created_at), same shape as the boilerplate's `RefreshToken`.
- Existing content tables unchanged. The seed still never deletes users and never overwrites a password.

### Admin API (`/api/admin/<block>`)

For each of the eight blocks: `GET` list, `POST` create, `PATCH /:id`, `DELETE /:id`, plus `PUT /order` taking the ids in the new order. Notes:

- Validation is hand-written per block (a small shared helper module, like `validate-signup.js`): trimmed strings with maximum lengths, required fields, numbers, icon names `[a-z0-9-]+`, image paths plain relative `[A-Za-z0-9_-./]` with no `..`, no `//`, no leading `/` (the same rules `blocks.js` enforces when rendering; reuse the same check so admin and renderer cannot disagree), **and the file must exist under `public/`**. Unknown fields are ignored; only the allowlisted fields go to Prisma. `**bold**` markers in plan attributes are kept as text.
- `recipes` carry their diet types (many-to-many `recipe_diet_types`, saved with the recipe in one transaction). `pricing` (plans: title, price, subtitle, attributes list, best-value flag) and `pricing_features` are separate lists with their own pages. `testimonials` belong to a customer (a `users` row, `onDelete: Restrict`): the testimonial form edits the text, `is_shown`, and the customer's name and avatar. The builder decides how a new testimonial gets its customer (my suggestion: create a CUSTOMER row with a generated placeholder email) but must never change `email`, `heard_from` or `confirmed_at` of a real sign-up, and never deletes a user.
- Schema already restricts deleting a diet type used by a recipe: answer 409 with a clear message instead of a 500. A testimonial must always keep a valid customer (the known page-load risk "a testimonial without a customer makes the whole content load throw" must not become reachable from the admin).
- Reordering is one transaction.
- `GET /api/admin/images`: lists image files under `public/img` for the picker (names only, never outside `public/img`).
- After every successful write, call `content.invalidate()` (new method on `createContentSource`) so the next page request reloads. A failed write changes nothing.
- Responses never include `password_hash`. VIEWER gets 403 on every non-GET route.

### Admin pages (`public/admin/`)

- `index.html` (sign-in, with the demo login hint left out; Chris gives the demo credentials himself), `dashboard.html` (one card per block with its item count and a link to the public page), one page per block, shared `js/layout.js`, `js/auth.js`, `js/ui.js` ported from the boilerplate (sidebar, header, `esc()`, toast, confirm dialog, field errors), signed-in page structure and conventions as in the boilerplate (`data-page`, `aria-current`, `invisible` body until the session is checked).
- Look: the boilerplate's (slate neutrals plus indigo `brand`), not Omnifood's orange. WCAG 2.2 AA: labels, keyboard use, visible focus, contrast.
- Editing UI: list with edit/delete, a dialog (or panel) form per item, up/down buttons for ordering (drag and drop is not needed; buttons keep it accessible and simple), image fields use a picker fed by `/api/admin/images` with a small preview. VIEWER sees the same pages; save/delete/reorder controls are disabled with a note ("Demo account: read-only"), and the server refuses anyway.
- Static `/admin/*.html` pages are served by the existing static middleware, so they are public files that hide themselves client-side; all real data comes only from protected routes (known limit, same as the boilerplate).

### Security headers

- The public page's helmet CSP is unchanged. Mount a second helmet policy for `/admin` and `/api/admin` before the static middleware (see above). `Cache-Control: no-store` on `/api/admin`. Add a test that the public page's CSP still has no third-party script source and the admin policy only adds the Tailwind CDN.

### Tests (Vitest, no test touches the database)

- Admin routes get the same injected-fake treatment as the sign-up routes: a fake content store and a fake users/tokens store through `createApp`. Cover: login (success, wrong password, unknown email, VIEWER allowed, CUSTOMER refused), refresh rotation and reuse, every route refuses without a session, VIEWER gets 403 on writes, CSRF missing/forged -> 403, validation errors per block (bad path, missing file, too long, bad icon), reorder, 409 on protected relations, `invalidate()` called after a write and not after a failed one, golden test and CSP test still green. Page tests: admin pages have no inline scripts or `on*=` attributes, every in-page link has a target.

## Left to the builder

- Exact field lists and limits per block (from the schema and seed data), the shape of the validation helper, the layout of the editing dialogs, file names, how the cache invalidation is exposed, the order of work (suggested: auth + security first with tests, then one block end to end (features), then the rest).
- After each block: typecheck, lint, tests; run the `security-reviewer` subagent before calling the feature done; update `CLAUDE.md` (Tailwind exception, `/admin`, new env names, new commands) and the README.
- Checking in a browser with screenshots (desktop and phone) once the migrations are applied; the Playwright MCP tools write under the Admin Panel Sample folder, delete `.playwright-mcp/` afterwards.

## Open points (my calls, Chris can change them)

- Script for creating users instead of SQL.
- Cache is cleared on save (visible at once).
- Buttons for ordering instead of drag and drop.
- Refuse (409) instead of cascading when a diet type or customer is still referenced.
