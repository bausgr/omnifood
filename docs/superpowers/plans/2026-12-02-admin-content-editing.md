# Admin Content Editing Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An admin area under `/admin` in the Omnifood Express app where staff sign in and edit the eight database-backed page blocks, with a read-only VIEWER role for customer demos.

**Architecture:** Port the Admin Panel Sample's auth (argon2id, JWT access cookie, rotating hashed refresh tokens, CSRF, rate limits) to plain JS under `src/admin/`. A store layer (`createAdminStore(prisma)`) holds all Prisma access; routers take injected stores so tests use fakes. Static admin pages under `public/admin/` (Tailwind Play CDN, scripts in files) call `/api/admin/*`; every write ends with `content.invalidate()`.

**Tech Stack:** Node 22 ES modules, Express 5, Prisma 7 (TS layer only), Vitest + supertest, `@node-rs/argon2`, a JWT library and `cookie-parser` (same ones as the Admin Panel Sample), Tailwind Play CDN on `/admin` only, Ionicons (already served at `/vendor/ionicons`).

**Spec:** `docs/superpowers/specs/2026-12-02-admin-content-editing-design.md`. Reference code for the auth port: `C:\Claude Code\Admin Panel Sample\src\auth\` and `src\lib\security.ts`, browser helpers `public\js\auth.js`, `layout.js`, `ui.js`. Port behaviour; do not import across projects.

## Global Constraints

- App code is plain JavaScript ES modules; hand-written validation; **no Zod**, no TypeScript outside the Prisma layer, no Vue. Tailwind only on `/admin` pages (record this exception in `CLAUDE.md`).
- The public page's CSP and `public/` pages are unchanged. `/admin` and `/api/admin` get their own helmet policy = the public policy plus `https://cdn.tailwindcss.com` in `script-src`; no `'unsafe-inline'` for scripts; admin scripts are files; no `on*=` attributes.
- Cookies: `access_token` (HS256 JWT, 15 min, path `/`), `refresh_token` (32 random bytes stored as SHA-256, path `/api/admin/auth`, 7 days, 30 with remember-me), httpOnly, SameSite=Lax, Secure in production. `JWT_SECRET` >= 32 characters.
- State-changing admin requests need `X-CSRF-Token` equal to the readable `csrf_token` cookie (43-char base64url) plus same-origin `Origin`/`Sec-Fetch-Site`. Limits (in memory): `/api/admin` 300/min, login 10 per 15 min, refresh 30/min, JSON 429.
- Only active users with role ADMIN or VIEWER and a password hash can sign in; one error for every failure; argon2 verify always runs. VIEWER may only `GET`; ADMIN may write. `requireAuth` reloads the user from the database every request. No response contains `password_hash`.
- Image paths: the same rules the renderer enforces (`[A-Za-z0-9_-./]`, no `..`, no `//`, no leading `/`), file must exist under `public/img`, extension in `.jpg .jpeg .png .webp .svg .gif`. Icon names `[a-z0-9-]+`.
- Never read `.env`. New variable names go into `.env.example`. **Ask Chris before every `prisma migrate` / `prisma db` command and before every `npm install`.** There is no git repo yet: the checkpoint after each task is `npm run typecheck`, `npm run lint`, `npm test` (all green), no commit steps.
- No test touches a database. `public/index.html` markers, `tests/blocks.test.js` golden test and the public CSP stay as they are.

## Review Focus

Failure modes the spec implies but a straightforward test list would miss; each has its test in the named task.

1. An image field that points at a real, non-image or out-of-folder file (`../.env`, `index.html`, `img/../../package.json`, `img/x.svg\0`) must be refused, not stored (Task 5).
2. A reorder request with missing, duplicate or foreign ids (or ids deleted meanwhile by a second admin) must answer 400 and change nothing (Task 5).
3. HTML in a text field (`<img src=x onerror=alert(1)>`) must come out escaped on the public page and in the admin lists (Tasks 7 and 8).
4. Numbers: rating `4.55`, calories `-1` or `12abc`, blank values, price `1e3`, `-5`, `9.999` must give a 400 with a field message, never `NaN`, `0` or a rounded value (Tasks 9 and 11).
5. Deleting every row of a block makes the public page show the built-in HTML backup list again (existing renderer rule); the page must still answer 200, and the admin must tell the editor so (Task 7).

## File Structure

- Create `src/admin/passwords.js`, `tokens.js`, `middleware.js`, `security.js`, `auth-routes.js`, `auth-store.js`: auth port.
- Create `src/admin/validate.js` (shared field checks), `images.js` (image path check + listing), `store.js` (all Prisma access for the eight blocks), `block-router.js` (generic CRUD + reorder router factory), `blocks/*.js` (one validator + store spec per block), `routes.js` (mounts everything under `/api/admin`).
- Modify `src/app.js` (accept `admin`, split CSP, mount routes), `src/server.js`, `src/config.js`, `src/lib/content.js` (`invalidate()`), `src/lib/blocks.js` (export the image-path check for reuse), `prisma/schema.prisma`, `.env.example`, `package.json`, `eslint.config.js` (browser globals for `public/admin/js`), `CLAUDE.md`, `README.md`.
- Create `public/admin/*.html`, `public/admin/js/*.js`, `scripts/create-user.js`.
- Tests in `tests/admin-*.test.js`.

---

### Task 1: Config, environment, dependencies

**Files:**
- Modify: `src/config.js`, `.env.example`, `package.json`, `tests/helpers.js`, `tests/app.test.js` (the `loadConfig` tests)

**Interfaces:**
- Produces: `loadConfig(env)` also returns `jwtSecret: string`; `testConfig()` and `validEnv()` in `tests/helpers.js` include `jwtSecret: 'j'.repeat(32)` / `JWT_SECRET`.

- [ ] **Step 1: Failing tests** in `tests/app.test.js` (next to the existing config tests): `loadConfig` throws listing `JWT_SECRET is missing` when absent and `JWT_SECRET must be at least 32 characters` for 31 characters; returns `jwtSecret` when valid. Update `validEnv`/`testConfig` in helpers.
- [ ] **Step 2:** `npx vitest run tests/app.test.js` fails on the new tests.
- [ ] **Step 3:** Implement in `loadConfig` with the same `required()` pattern as `TOKEN_SECRET`. Add `JWT_SECRET=` to `.env.example`.
- [ ] **Step 4: Ask Chris to approve the installs, then run** `npm install @node-rs/argon2 cookie-parser <jwt library>` (versions copied from the Admin Panel Sample's `package.json`; read only that file). Run `npm audit` and report findings (the 3 known `effect` findings from the Prisma CLI are expected).
- [ ] **Step 5:** Tell Chris to add `JWT_SECRET` to his `.env` (the server will refuse to start without it). Checkpoint: typecheck, lint, tests.

---

### Task 2: Schema changes and migration

**Files:**
- Modify: `prisma/schema.prisma`
- Create: `prisma/migrations/<timestamp>_admin_auth/` (generated)

**Interfaces:**
- Produces: `Role` enum gains `VIEWER`; model `RefreshToken` (`id` Int pk autoincrement, `userId` -> `users` with `onDelete: Cascade`, `tokenHash` String `@unique`, `expiresAt` DateTime, `revokedAt` DateTime?, `createdAt` DateTime default now) mapped to table `refresh_tokens` with snake_case columns; `User.refreshTokens RefreshToken[]`.

- [ ] **Step 1:** Edit the schema as above, following the Admin Panel Sample's `RefreshToken` model and the existing `@map` style.
- [ ] **Step 2:** `npx prisma validate` and `npm run db:generate` (these run without touching the database). `npm run typecheck`, `npm test` stay green (the seed tests must still pass).
- [ ] **Step 3: Ask Chris for explicit approval, then** `npm run db:migrate -- --name admin_auth`. Expected: migration created and applied to the local `omnifood` database; the seed is not re-run.

---

### Task 3: Passwords and tokens

**Files:**
- Create: `src/admin/passwords.js`, `src/admin/tokens.js`
- Test: `tests/admin-tokens.test.js`

**Interfaces:**
- Produces:
  - `hashPassword(plain: string): Promise<string>` (argon2id, `@node-rs/argon2`).
  - `verifyPassword(hash: string | null, plain: string): Promise<boolean>` always runs one verify; with `null` it verifies against a module-level dummy hash and returns `false`.
  - `signAccessToken(user: {id, role}, secret: string, now?: number): string`; `verifyAccessToken(token: string, secret: string, now?: number): { userId: number } | null` (issuer/audience set, `null` for tampered, expired or wrong-secret tokens).
  - `newRefreshToken(): { token: string, hash: string }`; `hashRefreshToken(token: string): string` (hex SHA-256).

- [ ] **Step 1: Failing tests:** password round trip true/false; `verifyPassword(null, 'x')` is `false`; access token verifies and yields `userId`; expired (`now` > 15 min later), wrong secret and a token with a changed payload give `null`; `hashRefreshToken(newRefreshToken().token)` equals the returned `hash`; two tokens differ and `token` is 43 characters.
- [ ] **Step 2:** Run, expect FAIL (module missing). **Step 3:** Implement the signatures above, porting from the Admin Panel Sample's `tokens.ts`. **Step 4:** Run, expect PASS.

---

### Task 4: Auth store, middleware, security, auth routes, app wiring

**Files:**
- Create: `src/admin/auth-store.js`, `middleware.js`, `security.js`, `auth-routes.js`
- Modify: `src/app.js`, `src/server.js`
- Test: `tests/admin-auth.test.js`, `tests/admin-security.test.js` (plus a small in-memory `fakeAuthStore()` in `tests/helpers.js`)

**Interfaces:**
- `createAuthStore(prisma)` returns `{ findUserByEmail(email), findUserById(id), saveRefreshToken({userId, tokenHash, expiresAt}), findRefreshToken(tokenHash), revokeRefreshToken(tokenHash): Promise<boolean>` (conditional `updateMany` where `revokedAt` is null; true only if it revoked), `revokeAllRefreshTokens(userId) }`. Users returned as `{ id, name, email, role, passwordHash, isActive }`.
- `security.js` exports `adminSecurityHeaders(): RequestHandler` (helmet, the public directives plus `https://cdn.tailwindcss.com` in `scriptSrc`), `issueCsrfCookie`, `csrfProtection`, `createLimiter({ name, windowMs, limit })` (express-rate-limit, JSON 429).
- `middleware.js` exports `requireAuth({ auth, config })` (sets `req.user = { id, name, email, role }`; 401 JSON otherwise) and `requireAdmin` (403 unless ADMIN).
- `createAuthRouter({ auth, config, now })` mounted at `/api/admin/auth`: `POST /login`, `POST /refresh`, `POST /logout`, `GET /me`.
- `createApp({ config, brevo, users, content, admin, now, ipLimit })`: `admin` is `{ auth, store }`; with `admin` absent nothing under `/admin` or `/api/admin` is mounted (existing tests stay valid). Order for admin paths: admin helmet (public helmet is skipped for `/admin` and `/api/admin`, chosen per request), limiters, `no-store`, JSON body, cookie-parser, `issueCsrfCookie`, `csrfProtection` on `/api/admin`, then routes. The public `/api/signup` and `/api/confirm` behave exactly as before.
- Consumes: Task 3 functions.

- [ ] **Step 1: Failing tests** (supertest through `createApp` with fakes, 43-char CSRF token in tests): login succeeds for ADMIN and VIEWER and sets both cookies; wrong password, unknown email, inactive user, CUSTOMER role and a user without a password hash all return the same 401 body; `me` returns `{ name, email, role }` without a hash; refresh rotates (old token then revoked) and reuse of a revoked token revokes all of that user's tokens and answers 401; an expired access token with a valid refresh cookie gets 401 from `me`, then `refresh` issues a working one; login without `X-CSRF-Token`, with a mismatching one, and with a foreign `Origin` are 403; 11th login in 15 minutes is 429; admin paths carry a CSP containing `https://cdn.tailwindcss.com` and no `'unsafe-inline'` in `script-src`; the public `/` CSP contains neither `cdn.tailwindcss.com` nor `cookie`-related changes; `/api/admin/anything-unknown` is a JSON 404.
- [ ] **Step 2:** Run, expect FAIL. **Step 3:** Implement per the interfaces, porting `routes.ts`/`middleware.ts`/`security.ts` from the Admin Panel Sample (conditional revoke, dummy-hash verify, remember-me lifetimes, `trust proxy` stays off). Wire `server.js`: `createAuthStore(prisma)`, `createAdminStore(prisma)` (Task 5; until then pass a stub), `admin = { auth, store }`. **Step 4:** Run, expect PASS; run the whole suite (the public tests must be untouched).

---

### Task 5: Shared validation, images and the generic block router

**Files:**
- Create: `src/admin/validate.js`, `images.js`, `block-router.js`
- Modify: `src/lib/blocks.js` (export the existing image-path check as `isSafeImagePath(value): boolean`; the renderer keeps using it), `src/lib/content.js`
- Test: `tests/admin-validate.test.js`, `tests/admin-block-router.test.js`

**Interfaces:**
- `validate.js`: `text(value, { field, max, required = true }): { value } | { error }`; `wholeNumber(value, { field, min, max })`; `decimal(value, { field, min, max, places })` (string in, string out, rejects exponent, extra places, blanks); `iconName(value, { field })`; `fieldErrors(results): { fields } | null`.
- `images.js`: `createImageChecker({ publicDir }): { isValid(path: string): boolean, list(): string[] }`. `isValid` applies the Global Constraints rules and checks the file exists under `publicDir`; `list()` returns relative paths of image files under `public/img` (recursive, extension allowlist, sorted).
- `createBlockRouter({ name, store, validate, content })` returns an Express router: `GET /` -> `{ items }`; `POST /` (201 `{ item }`); `PATCH /:id`; `DELETE /:id` (204); `PUT /order` body `{ ids: number[] }`. `validate(body, { partial, images }) -> { data } | { fields }` (400 `{ error, fields }`). Store contract per block: `{ list(), create(data), update(id, data), remove(id), reorder(ids) }`; `update`/`remove` throw/return not-found as `null` (404); a store may throw an error with `code: 'IN_USE'` (409). Every successful write calls `content.invalidate()` once; a failed write never does. New items get `sortOrder = max + 1` (in the store).
- `createContentSource(...)` gains `invalidate(): void` (drops the cache; the next `load()` queries the database, sharing one in-flight load; if that reload fails, the stale copy is still served as today).

- [ ] **Step 1: Failing tests:** `images.isValid` accepts `img/logos/<existing file>` (use a real seed file) and refuses: `../.env`, `index.html`, `img/../../package.json`, `/img/x.png`, `img//x.png`, `img/missing.png`, `img/x.png\0`, `img/readme.txt`, and a path containing a space; `list()` contains only image files. Block router, with a fake store and a fake `content`: writes need ADMIN (VIEWER 403, no session 401), invalid body 400 with `fields` and no store call, `invalidate` called once per success and zero times after a 400/404/409, unknown id 404, `IN_USE` 409 with a message; reorder with duplicate ids, a missing id, an id not in `store.list()` or the wrong count -> 400 and `reorder` not called. `content.invalidate()` test in `tests/content.test.js`: a changed fake prisma result is visible on the next `load()` without waiting for the TTL; a failing reload after invalidate serves the stale copy.
- [ ] **Step 2:** Run, expect FAIL. **Step 3:** Implement. Reorder checks the submitted set equals the current id set before calling the store. **Step 4:** Run the whole suite, expect PASS (renderer and golden tests included).

---

### Task 6: Admin front-end shell, sign-in and dashboard

**Files:**
- Create: `public/admin/index.html` (sign-in), `public/admin/dashboard.html`, `public/admin/js/tailwind-config.js`, `js/auth.js`, `js/layout.js`, `js/ui.js`, `js/login.js`
- Modify: `eslint.config.js` (browser globals, `sourceType: 'script'` for `public/admin/js/**`)
- Create: `src/admin/routes.js` exporting `createAdminRouter({ auth, store, content, config, publicDir })`, mounted at `/api/admin` by `createApp` (Task 4 mounts only `/auth` until this exists); this task adds `GET /api/admin/stats`, later tasks add more routes to it
- Test: `tests/admin-pages.test.js`

**Interfaces:**
- Pages load, in order: the Tailwind Play CDN script, then `js/tailwind-config.js` (assigns `tailwind.config` with Inter and the `brand` indigo palette, the same values as the Admin Panel Sample), then the page scripts. No inline scripts or `on*=` attributes anywhere in `public/admin`.
- Ported browser helpers (names as in the boilerplate): `apiFetch(url, options)` (adds `X-CSRF-Token`; on 401 calls `/api/admin/auth/refresh` once and retries, else redirects to `/admin/`; fetches `/api/admin/auth/me` first when the CSRF cookie is missing), `requireSession()` (fills `data-user-name|role`, un-hides `body.invisible`, wires logout, sets `document.body.dataset.role`), `esc`, `toast`, `readError`, `showFieldErrors`, `confirmDialog`. Layout renders sidebar (Dashboard + one nav item per block), header and profile menu from a `NAV` list; marks `aria-current="page"`. Icons are Ionicons (`<ion-icon>` from `/vendor/ionicons`), not Font Awesome (my call: avoids a second third-party source).
- `GET /api/admin/stats` (staff): `{ counts: { features, steps, diets, recipes, testimonials, gallery, plans, planFeatures } }`; the dashboard shows one card per block with its count and an "Open page" link to `/`.
- Sign-in page: email, password, remember-me; shows the server's error; skips to the dashboard when already signed in; copy says nothing about demo credentials.

- [ ] **Step 1: Failing tests** (`admin-pages.test.js`, reading files): every `public/admin/*.html` has no inline `<script>` body and no `on\w+=` attribute, loads the CDN script before `tailwind-config.js`, and every in-page link and `data-page` value has a matching nav item; `/admin/` and `/admin/dashboard.html` are served with the admin CSP; the stats route 401s without a session.
- [ ] **Step 2:** Run, expect FAIL. **Step 3:** Build the pages and scripts. **Step 4:** Run tests, lint, typecheck. **Step 5 (needs Chris's `.env`, migration applied and a user from Task 12):** start the server on a free port and check the sign-in and dashboard in the browser at desktop and phone widths. **First confirm the Tailwind CDN works under the admin CSP** (brand colours visible, no CSP errors in the console); if it does not, stop and report instead of widening the policy.

---

### Task 7: Features block end to end (reference implementation)

**Files:**
- Create: `src/admin/store.js` (`createAdminStore(prisma)` with a `features` entry for now), `src/admin/blocks/features.js`, `public/admin/features.html`, `public/admin/js/editor.js`, `public/admin/js/blocks/features.js`
- Test: `tests/admin-features.test.js`; extend `tests/admin-pages.test.js`

**Interfaces:**
- `blocks/features.js` exports `validateFeature(body, { partial, images })`: `name` (text, max 80), `logoUrl` (image path, must pass `images.isValid`); PATCH accepts any subset; unknown keys ignored.
- `createAdminStore(prisma)` returns `{ features, steps, diets, recipes, testimonials, gallery, plans, planFeatures, counts() }`, each with the block store contract from Task 5. Writes that touch several rows (create's `sortOrder`, reorder) run in `prisma.$transaction`.
- `GET /api/admin/images` (staff): `{ images: string[] }` from `images.list()`.
- `editor.js` is a config-driven list + dialog editor: `initEditor({ endpoint, itemLabel, fields: [{ name, label, type: 'text'|'textarea'|'number'|'image'|'checkbox'|'icon', required }], renderRow(item) })`. It renders the list with Edit/Delete/Up/Down, the add/edit dialog (labels, `aria-invalid`, `[data-field-error=name]`), the image picker (select fed by `/api/admin/images` plus a preview `<img>`), and an empty state that says: "No items. The public page shows its built-in default list again while this is empty." For VIEWER (`body.dataset.role`) all write controls are disabled with the note "Demo account: read-only". Every API value reaches innerHTML through `esc()`.

- [ ] **Step 1: Failing tests:** create/edit/delete/reorder through `createApp` with fake stores and an authenticated ADMIN cookie; `logoUrl` of `../.env` -> 400 with `fields.logoUrl`; VIEWER `GET` 200 and `POST` 403; the Review Focus 1 and 2 cases exercised on this route; page test: `public/admin/features.html` exists, links `js/editor.js` and `js/blocks/features.js`, and `Review Focus 3` is covered by posting `name: '<img src=x onerror=alert(1)>'` through the route and rendering it with `createPageRenderer` using a fake content source (the output contains `&lt;img`, not `<img src=x`); Review Focus 5: a fake content source returning an empty `features` list gives `GET /` status 200 and the HTML backup list.
- [ ] **Step 2:** Run, expect FAIL. **Step 3:** Implement. **Step 4:** Run, expect PASS. **Step 5 (browser, after Task 12):** add, rename, reorder and delete a logo as ADMIN and see it on the public page right after saving; confirm the VIEWER cannot save. Restore the data afterwards (or re-run the seed with Chris's yes).

---

### Task 8: Steps, diet types, gallery, plan features

**Files:**
- Create: `src/admin/blocks/steps.js`, `diets.js`, `gallery.js`, `plan-features.js`; `public/admin/{steps,diets,gallery,plan-features}.html`; `public/admin/js/blocks/{steps,diets,gallery,plan-features}.js`
- Modify: `src/admin/store.js`, `src/admin/routes.js`, `NAV` in `public/admin/js/layout.js`
- Test: `tests/admin-simple-blocks.test.js`

**Interfaces:** same contract as Task 5. Fields: steps `title`, `description` (textarea), `imageUrl`; diets `title` (unique; duplicate -> 409 `IN_USE`-style message "already exists"; deleting a diet used by a recipe -> 409 "used by N recipes", from the Prisma `Restrict`); gallery `imageUrl`; plan features `icon` (`iconName`, and must be an existing file `node_modules/ionicons/dist/ionicons/svg/<icon>.svg` or the editor's icon list: my call: validate the pattern only, the page renderer already guards the rest), `title`, `description`.

- [ ] **Step 1: Failing tests** per block: valid create/edit, each invalid field case (blank title, 81+ characters, bad image, bad icon `Flame Outline`), unique/in-use 409s, HTML in `title` stored as is and escaped by the renderer (Review Focus 3, one block is enough besides features). **Step 2:** Run, expect FAIL. **Step 3:** Implement blocks, pages and nav entries by copying the Task 7 shape. **Step 4:** Run the suite, expect PASS.

---

### Task 9: Recipes

**Files:**
- Create: `src/admin/blocks/recipes.js`, `public/admin/recipes.html`, `public/admin/js/blocks/recipes.js`
- Modify: `src/admin/store.js`, `routes.js`, `layout.js` `NAV`; extend `editor.js` with a `type: 'multiselect'` field (checkbox list; options from `/api/admin/diets`)
- Test: `tests/admin-recipes.test.js`

**Interfaces:** fields `title`, `imageUrl`, `calories` (whole number >= 0, max 5000), `nutriscore` (whole number; allowed range = the range in `prisma/seed-data.ts`), `rating` (decimal, 0.0 to 5.0, one place), `ratingCount` (whole number >= 0), `dietTypeIds: number[]` (every id must exist; empty list allowed; duplicates collapsed). `store.recipes.create/update` write the recipe and replace its `recipe_diet_types` rows in one transaction. `list()` returns `dietTypeIds` per item.

- [ ] **Step 1: Failing tests:** valid recipe with two diets; Review Focus 4: `rating` `4.55`, `5.1`, `-1`, `abc`, `''`; `calories` `-1`, `12abc`, `1e3`, `''`; unknown diet id; non-array `dietTypeIds`; PATCH with only `title` keeps the diets. **Step 2-4:** run FAIL, implement, run PASS.

---

### Task 10: Testimonials

**Files:**
- Create: `src/admin/blocks/testimonials.js`, `public/admin/testimonials.html`, `public/admin/js/blocks/testimonials.js`
- Modify: `src/admin/store.js`, `routes.js`, `layout.js` `NAV`
- Test: `tests/admin-testimonials.test.js`

**Interfaces:** fields `description` (textarea, max 600), `isShown` (boolean), `customerName` (text, max 80), `avatarUrl` (image path, optional). `store.testimonials.create` creates a `users` row (role CUSTOMER, `email` = `testimonial-<random hex>@example.invalid`, no password, `heardFrom` null) and the testimonial in one transaction; `update` changes the testimonial and **only `name` and `avatarUrl`** of its customer; `remove` deletes the testimonial and then the customer row only if that row's email ends with `@example.invalid` (a created-for-testimonial customer) and no other testimonial uses it, so real sign-ups are never deleted. A testimonial always has a customer; a PATCH cannot unset it. `list()` returns every testimonial including hidden ones (`isShown` false), flagged in the UI.

- [ ] **Step 1: Failing tests:** create makes both rows (fake store records calls); update never passes `email`, `heardFrom` or `confirmedAt` to the user update (assert the exact `data` keys); removing a testimonial whose customer is a real sign-up keeps the user; `isShown: 'yes'` -> 400; description over 600 -> 400. **Step 2-4:** run FAIL, implement, run PASS.

---

### Task 11: Pricing plans

**Files:**
- Create: `src/admin/blocks/plans.js`, `public/admin/plans.html`, `public/admin/js/blocks/plans.js`
- Modify: `src/admin/store.js`, `routes.js`, `layout.js` `NAV`; extend `editor.js` with `type: 'list'` (add/remove/reorder text lines)
- Test: `tests/admin-plans.test.js`

**Interfaces:** fields `title` (max 40), `price` (decimal string, >= 0, at most 2 places, max 9999.99), `subtitle` (optional, max 120), `attributes` (array of 1 to 10 strings, each max 120; `**bold**` markers kept as typed). `is_best_value` is not edited because the content loader does not use it (my call; mention in the plan page notes). The public renderer decides the plan CSS class from the title, so renaming a plan changes its styling slug: show a hint under the title field.

- [ ] **Step 1: Failing tests:** Review Focus 4: price `1e3`, `-5`, `9.999`, `10000`, `''`, `abc`; attributes empty, 11 items, a non-string item; valid plan with `**bold**` attribute round-trips and the renderer produces `<strong>`. **Step 2-4:** run FAIL, implement, run PASS.

---

### Task 12: User creation script

**Files:**
- Create: `scripts/create-user.js`, `src/admin/staff-user.js`
- Modify: `package.json` (script `"admin:user": "node --env-file-if-exists=.env --import tsx scripts/create-user.js"`), `eslint.config.js` if `scripts/` needs globals
- Test: `tests/admin-staff-user.test.js`

**Interfaces:**
- `upsertStaffUser(prisma, { email, name, role, passwordHash }): Promise<{ id, email, role, created: boolean }>`: `role` must be `ADMIN` or `VIEWER` (otherwise throws); lower-cases the email; creates the user or, for an existing row (a sign-up with the same email included), updates `name`, `role`, `passwordHash`, `isActive: true` and nothing else; revokes that user's refresh tokens on a password change.
- CLI: `npm run admin:user -- <email> <name> <ADMIN|VIEWER>`; the password is read from a prompt (echo off, typed twice, at least 12 characters), never from arguments or env, and is never printed.

- [ ] **Step 1: Failing tests** (fake prisma): create new VIEWER; existing CUSTOMER with the same email keeps `heardFrom` and `confirmedAt` untouched and gets the role and hash; invalid role throws; email is lower-cased; refresh tokens revoked on update. **Step 2-4:** run FAIL, implement `staff-user.js` and the thin CLI (hashing through `hashPassword`), run PASS.
- [ ] **Step 5: Ask Chris,** then he runs the script himself for his ADMIN account and for the demo VIEWER (the script writes to his local database, so it needs his go-ahead like any db command).

---

### Task 13: Documentation, review and verification

**Files:**
- Modify: `CLAUDE.md` (admin section: `/admin`, Tailwind exception and the CSP split, new env `JWT_SECRET`, `admin:user`, roles, cache invalidation, limits, status), `README.md` (setup steps for the admin), `.env.example`

- [ ] **Step 1:** Run `npm run typecheck`, `npm run lint`, `npm test`, `npm audit`; report results as they are (including any check that could not run).
- [ ] **Step 2:** Run the `security-reviewer` subagent on the admin code; fix findings; summarize them to Chris.
- [ ] **Step 3 (after the migration and the users exist):** In the browser, at desktop 1440x900 and phone 390x844: sign in as ADMIN, edit one item per block and see it on the public page right away, reorder, delete, and sign in as VIEWER and confirm every write control is disabled and a forged `fetch` write returns 403. Restore the data. Delete the `.playwright-mcp/` folder it leaves in the Admin Panel Sample folder.
- [ ] **Step 4:** Update `CLAUDE.md` so it describes what exists, then report the status to Chris.

---

## Self-review

- **Spec coverage:** auth and roles (Tasks 3, 4, 12); two migrations (Task 2; the enum value and table are one migration, noted: the spec said two, one is enough); CSP split (Task 4); eight blocks (Tasks 7 to 11, `testimonials_images` = gallery and `pricing_features` = plan features in Task 8); images picker and validation (Task 5, 7); cache clear (Task 5); VIEWER read-only server and UI (Tasks 4, 5, 7); pages and ported helpers (Task 6); tests and docs (all, 13); non-goals untouched.
- **Names:** `createAdminStore`, `createBlockRouter`, `createAuthStore`, `createImageChecker`, `isSafeImagePath`, `content.invalidate`, `initEditor` are used consistently across tasks.
- **Calls made in this plan (not in the spec):** one migration instead of two; Ionicons instead of Font Awesome in the admin; `is_best_value` not editable; the Tailwind config moves to a script file because inline config is blocked by the admin CSP; created testimonial customers use `@example.invalid` emails so they can be told apart from real sign-ups.
