# Omnifood step 1: Node server, navigation, responsive layout, sign-up — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Serve Omnifood from an Express server, make header/hero links scroll to their sections, make the page responsive with a mobile menu and sticky header, and make the sign-up form register people in Brevo with a confirm-by-click welcome email.

**Architecture:** `src/app.js` exports `createApp({ config, brevo })` (dependencies injected so tests pass a fake Brevo client); `src/server.js` wires the real config and Brevo client and listens. The page lives in `public/` as static files; `public/js/script.js` (vanilla JS) handles the mobile nav, sticky header, form submit and the confirmation notice. Confirmation tokens are HMAC-signed, so no database is needed.

**Tech Stack:** Node 24, plain JavaScript (ES modules), Express 5, helmet, express-rate-limit (no Zod: Chris's choice, hand-written validation), Brevo REST API v3 via built-in `fetch`; Vitest + supertest; ESLint (flat config).

**Spec:** `docs/superpowers/specs/2026-12-02-node-server-signup-design.md`

## Global Constraints

- No TypeScript, no Tailwind, no Vue, no database. Plain JS ES modules (`"type": "module"`), hand-written CSS.
- Node 24: `.nvmrc` = `24`, `"engines": { "node": ">=24" }`. Env vars load with `node --env-file-if-exists=.env` (no dotenv).
- Never read, print or edit `.env`. `.env.example` lists names only: `PORT`, `BASE_URL`, `TOKEN_SECRET`, `BREVO_API_KEY`, `BREVO_LIST_ID`, `BREVO_SENDER_EMAIL`, `BREVO_SENDER_NAME`.
- No git in this step: there are no commit steps. Each task ends with tests/lint green instead.
- Desktop look of the page must not change except for the fixes.
- Footer links and social icons stay `href="#"`. "See all recipes" stays `href="#"`.
- Brevo base URL `https://api.brevo.com/v3`, auth header `api-key`. Contact lookups use `/contacts/{encodeURIComponent(email)}?identifierType=email_id`. Brevo allows one body type per email request: send `htmlContent` only (the confirm link appears as a button and as visible text in the HTML).
- Brevo attributes: `FIRSTNAME`, `LASTNAME`, `HEARD_FROM` (text), `CONFIRMED` (boolean), `SIGNUP_DATE`, `CONFIRMED_AT` (date, `YYYY-MM-DD`).
- Same JSON response `{ ok: true }` for new, unconfirmed-existing and confirmed-existing sign-ups.
- Token lifetime 48 hours; `TOKEN_SECRET` at least 32 characters.
- Limits: sign-up/confirm 5 requests per 15 minutes per IP; 1 welcome email per address per 10 minutes. In-memory for this step.
- Test sign-ups only with real inboxes Chris controls (Gmail `+` aliases), never made-up addresses.

## Review Focus

1. **Email with uppercase letters or surrounding spaces** (`  Me+Test@Gmail.com `) → stored and looked up as `me+test@gmail.com`; one contact, not two. Test in Task 7.
2. **`+` in the email** (Gmail aliases are the planned test inboxes) → URL-encoded in Brevo paths so `+` isn't read as a space. Test in Task 5.
3. **Full name with one word or extra spaces** (`"Cher"`, `"  Ana   Maria  Lopez "`) → `FIRSTNAME` `Cher`, `LASTNAME` empty; `Ana` / `Maria Lopez`. Test in Task 7.
4. **Name containing HTML** (`<b>Eve</b>`) → escaped in the welcome email, never rendered as markup. Test in Task 6.
5. **Ionicons and Google Fonts under the CSP** → icons and font still load with helmet on (icons are fetched from unpkg and inject styles). Checked in the browser in Task 3 and Task 8 (no CSP errors in the console).

---

### Task 1: Project scaffold and Express server serving the page

**Files:**
- Create: `package.json`, `.nvmrc`, `.gitignore`, `.env.example`, `eslint.config.js`, `src/config.js`, `src/app.js`, `src/server.js`, `tests/app.test.js`
- Move: `index.html`, `css/`, `img/` → `public/index.html`, `public/css/`, `public/img/`
- Modify: `CLAUDE.md` (new layout, commands, server, Brevo flow, env names, "no git yet")

**Interfaces:**
- Produces: `loadConfig(env = process.env) -> { port: number, baseUrl: string, tokenSecret: string, brevo: { apiKey, listId: number, senderEmail, senderName } }` — throws `Error` listing every invalid or missing variable (plain checks). `createApp({ config, brevo }) -> express.Application`. Tests build config with a helper `testConfig()` in `tests/helpers.js` (`baseUrl: 'http://localhost:3000'`, a 43-char `tokenSecret`, fake Brevo values).

- [ ] **Step 1: Create `package.json`** — `"type": "module"`, `"private": true`, engines `>=24`, scripts: `dev` = `node --env-file-if-exists=.env --watch src/server.js`, `start` = `node --env-file-if-exists=.env src/server.js`, `test` = `vitest run`, `lint` = `eslint .`. `.nvmrc` = `24`. `.gitignore`: `node_modules`, `.env*`, `!.env.example`, `coverage`, `.playwright-mcp`. `.env.example` with the seven names, empty values (`PORT=3000`, `BASE_URL=http://localhost:3000` are fine as defaults).
- [ ] **Step 2: Install** — `npm install express@5 helmet express-rate-limit` and `npm install -D vitest supertest eslint @eslint/js globals`. Then `npm audit` and report findings.
- [ ] **Step 3: Move the site into `public/`** (`index.html`, `css`, `img`). `content.md`, `CLAUDE.md`, `docs/` stay at the root.
- [ ] **Step 4: Write failing tests** in `tests/app.test.js`:
  - `GET /` → 200, `content-type` html, body contains `<title>Omnifood</title>`.
  - `GET /css/style.css` → 200.
  - `GET /` has `content-security-policy` containing `https://unpkg.com` and `https://fonts.googleapis.com`, and `x-content-type-options: nosniff`.
  - `GET /api/nope` → 404 JSON `{ error: 'Not found' }`.
  - `loadConfig({})` throws; `loadConfig` with `TOKEN_SECRET` of 31 chars throws; valid env returns `brevo.listId` as a number.
- [ ] **Step 5: Run** `npm test` — expected FAIL (modules missing).
- [ ] **Step 6: Implement** `src/config.js`, `src/app.js` (helmet with CSP: `default-src 'self'`; `script-src 'self' https://unpkg.com`; `style-src 'self' https://fonts.googleapis.com 'unsafe-inline'` (ionicons injects styles; comment why); `font-src 'self' https://fonts.gstatic.com`; `img-src 'self' data:`; `connect-src 'self' https://unpkg.com`; `express.static('public')` resolved from the file's location; JSON 404 for `/api/*`; JSON 500 handler that logs and returns `{ error: 'Something went wrong' }`), `src/server.js` (loadConfig, createBrevoClient from Task 5 — until Task 5 exists pass `brevo: null`, listen on `config.port`, log the URL). `eslint.config.js`: `@eslint/js` recommended, `globals.node` for `src`/`tests`, `globals.browser` for `public/js`.
- [ ] **Step 7: Run** `npm test` and `npm run lint` — expected PASS / no errors.
- [ ] **Step 8: Update `CLAUDE.md`** for the new layout and commands.

### Task 2: Section links and smooth scrolling

**Files:**
- Modify: `public/index.html`, `public/css/general.css`
- Test: `tests/page.test.js`

**Interfaces:** none (static markup).

- [ ] **Step 1: Write failing test** `tests/page.test.js` reads `public/index.html` from disk and asserts:
  - section ids exist: `how`, `meals`, `testimonials`, `pricing`, `cta`;
  - header nav hrefs in order: `#how`, `#meals`, `#testimonials`, `#pricing`, `#cta`;
  - hero "Start eating well" → `#cta`, "Learn more" → `#how`; both pricing "Start eating well" buttons → `#cta`; logo link → `#`;
  - every `href="#something"` (non-empty fragment) points to an existing id.
- [ ] **Step 2: Run** `npx vitest run tests/page.test.js` — expected FAIL.
- [ ] **Step 3: Implement** — add the ids and hrefs. In `general.css`: `html { scroll-behavior: smooth; }` and `section[id] { scroll-margin-top: 8rem; }` (header height in sticky state).
- [ ] **Step 4: Run** the test — expected PASS.

### Task 3: Responsive layout, mobile menu, sticky header

**Files:**
- Create: `public/css/queries.css`, `public/js/script.js`
- Modify: `public/index.html` (link `queries.css` after `style.css`; `<script defer src="js/script.js">`; mobile nav button), `public/css/style.css` (mobile nav and sticky styles)
- Test: `tests/page.test.js` (extend)

**Interfaces:**
- Produces in `script.js`: `initMobileNav()`, `initStickyHeader()`; later tasks add `initSignupForm()` and `initConfirmNotice()` and call all four on load.

- [ ] **Step 1: Extend the failing test**: a `<button class="btn-mobile-nav">` exists with `aria-label`, `aria-expanded="false"` and `aria-controls` equal to the nav's id; page links `css/queries.css` after `css/style.css`; `js/script.js` is loaded with `defer`; no inline `<script>` without `src` and no `on*=` attributes (CSP).
- [ ] **Step 2: Run** — expected FAIL.
- [ ] **Step 3: Implement markup and `queries.css`** — breakpoints in `em` (around 84, 75, 59, 44, 34; exact values are the builder's call). Root font-size steps down (62.5% → about 56% → 50%). Grids drop to 2 then 1 column; hero, testimonials (+gallery), CTA and footer stack; below ~59em the nav is a full-screen overlay (hidden with `opacity`, `visibility`, `pointer-events`, and `transform`), shown when `.header.nav-open`.
- [ ] **Step 4: Implement `initMobileNav()`** — button toggles `.nav-open` and `aria-expanded`, swaps the menu/close icon; nav link click and Escape close it; on close, focus returns to the button.
- [ ] **Step 5: Implement `initStickyHeader()`** — IntersectionObserver on `.section-hero` (`rootMargin: '-80px'`, threshold 0) toggles `body.sticky`; `.sticky .header` is `position: fixed`, full width, top 0, height 8rem, translucent `#fdf2e9`, shadow, `z-index: 999`; `.sticky .section-hero` gets `margin-top: 9.6rem` to avoid a jump.
- [ ] **Step 6: Run** `npm test` and `npm run lint` — expected PASS.
- [ ] **Step 7: Browser check** — `npm run dev`, open http://localhost:3000 with the Playwright MCP browser at 1440×900, 768×1024 and 390×844: screenshots of hero, meals, pricing, CTA, footer; open/close the mobile menu; scroll to see the sticky header; click each nav link. Console: no CSP or 404 errors; icons and Rubik font load. Desktop must look as before. Delete `.playwright-mcp/` afterwards.

### Task 4: Confirmation tokens

**Files:**
- Create: `src/lib/token.js`
- Test: `tests/token.test.js`

**Interfaces:**
- Produces: `signToken(email: string, secret: string, { now = Date.now(), ttlMs = 48 * 3600_000 } = {}) -> string` (format `base64url(JSON {email, exp}).base64url(HMAC-SHA256)`); `verifyToken(token: unknown, secret: string, { now = Date.now() } = {}) -> { ok: true, email } | { ok: false, reason: 'invalid' | 'expired' }`.

- [ ] **Step 1: Write failing tests**: round trip returns the email; at `now + 48h + 1ms` → `expired`; changed payload or signature → `invalid`; wrong secret → `invalid`; `''`, `'abc'`, `null`, a token with three parts, non-JSON payload → `invalid` (never throws); signature check uses equal-length buffers (different-length signature → `invalid`, not an exception).
- [ ] **Step 2: Run** `npx vitest run tests/token.test.js` — expected FAIL.
- [ ] **Step 3: Implement** with `node:crypto` `createHmac` and `timingSafeEqual` (check signature before parsing the payload; check `exp` after).
- [ ] **Step 4: Run** — expected PASS.

### Task 5: Brevo client

**Files:**
- Create: `src/lib/brevo.js`
- Modify: `src/server.js` (use the real client)
- Test: `tests/brevo.test.js`

**Interfaces:**
- Produces: `class BrevoError extends Error { status: number }`; `createBrevoClient({ apiKey, fetchImpl = fetch }) -> { getContact(email) -> Promise<{ attributes: object, listIds: number[] } | null>, createContact({ email, attributes, listIds }) -> Promise<void>, updateContact(email, attributes) -> Promise<void>, sendEmail({ sender: { email, name }, to: [{ email, name }], subject, htmlContent }) -> Promise<void> }`. Non-2xx → `BrevoError` with the status and Brevo's `message` (never the API key); `getContact` returns `null` on 404.

- [ ] **Step 1: Write failing tests** with a fake `fetchImpl` recording calls:
  - `getContact('me+test@gmail.com')` calls `https://api.brevo.com/v3/contacts/me%2Btest%40gmail.com?identifierType=email_id` with header `api-key` and returns the parsed body; 404 → `null`; 500 → rejects `BrevoError` with `status` 500.
  - `createContact` → `POST /contacts` with JSON `{ email, attributes, listIds }`.
  - `updateContact` → `PUT /contacts/{encoded}?identifierType=email_id` with `{ attributes }`; 204 resolves.
  - `sendEmail` → `POST /smtp/email` with the given body.
  - Every request sends `content-type: application/json` and `accept: application/json`.
- [ ] **Step 2: Run** — expected FAIL.
- [ ] **Step 3: Implement** with a single private `request(method, path, body)` helper.
- [ ] **Step 4: Run** — expected PASS. Wire `createBrevoClient({ apiKey: config.brevo.apiKey })` into `src/server.js`.

### Task 6: Welcome email

**Files:**
- Create: `src/emails/welcome.js`, `src/lib/escape.js`
- Test: `tests/welcome.test.js`

**Interfaces:**
- Produces: `escapeHtml(value: string) -> string` (escapes `& < > " '`); `renderWelcomeEmail({ firstName: string, confirmUrl: string }) -> { subject: string, html: string }`.

- [ ] **Step 1: Write failing tests**: subject is exactly `Welcome to Omnifood - please confirm your registration`; html contains `Hi Ana,` for `firstName: 'Ana'`; the confirm URL appears twice (button `href` and visible text); contains `Confirm my registration`, `48 hours`, and `#e67e22`; `firstName: '<b>Eve</b>'` → contains `&lt;b&gt;Eve&lt;/b&gt;` and not `<b>Eve</b>`; URL with `&` is escaped as `&amp;` in the attribute.
- [ ] **Step 2: Run** — expected FAIL.
- [ ] **Step 3: Implement** — table-based HTML, inline styles, Rubik with sans-serif fallback, body copy: greeting, two lines on Omnifood (from `content.md` summary), orange button, "Or paste this link into your browser:" + link, "This link expires in 48 hours. If you didn't sign up, you can ignore this email."
- [ ] **Step 4: Run** — expected PASS.

### Task 7: Sign-up and confirm API

**Files:**
- Create: `src/routes/signup.js`, `src/lib/throttle.js`, `src/lib/same-origin.js`
- Modify: `src/app.js` (body parser `express.json({ limit: '10kb' })`, mount router at `/api`)
- Test: `tests/signup.test.js`, `tests/throttle.test.js`

**Interfaces:**
- Consumes: `signToken`/`verifyToken` (Task 4), Brevo client shape and `BrevoError` (Task 5), `renderWelcomeEmail` (Task 6), config (Task 1).
- Produces: `createEmailThrottle({ windowMs }) -> { allow(key: string, now = Date.now()) -> boolean }`; `sameOrigin(baseUrl) -> express middleware` (403 `{ error: 'Forbidden' }` when `Origin` is missing or differs from `new URL(baseUrl).origin`); `createSignupRouter({ config, brevo, now? }) -> express.Router` with `POST /signup` and `POST /confirm`. `heardFrom` values: `friends`, `youtube`, `podcast`, `ad`, `others`.

- [ ] **Step 1: Write failing tests** (`createApp` with a fake Brevo object built from `vi.fn()`; every request sets `Origin: http://localhost:3000` unless the test is about Origin):
  - valid sign-up, contact not found → 200 `{ ok: true }`; `createContact` called with `email` lowercased/trimmed, `listIds: [config.brevo.listId]`, attributes `FIRSTNAME`, `LASTNAME`, `HEARD_FROM`, `CONFIRMED: false`, `SIGNUP_DATE: 'YYYY-MM-DD'`; `sendEmail` called once to that email with a `BASE_URL/?confirm=<token>` link that `verifyToken` accepts.
  - `"  Me+Test@Gmail.com "` → contact created as `me+test@gmail.com`.
  - names: `"Cher"` → `FIRSTNAME: 'Cher', LASTNAME: ''`; `"  Ana   Maria  Lopez "` → `Ana` / `Maria Lopez`.
  - existing unconfirmed → 200 `{ ok: true }`, no `createContact`/`updateContact`, `sendEmail` once.
  - existing confirmed (`CONFIRMED: true`) → 200 `{ ok: true }`, no writes, no `sendEmail`.
  - second sign-up for the same address within 10 minutes → 200 `{ ok: true }`, `sendEmail` not called again.
  - non-string values (`fullName: 123`, `email: ['a@b.co']`) → 400 with those fields, never coerced.
  - invalid input (missing name, 1-char name, 81-char name, bad email, `heardFrom: 'tv'`) → 400 `{ error: 'Please check the form.', fields: { <name>: <message> } }` with field keys `fullName`/`email`/`heardFrom`.
  - honeypot `company` non-empty → 200 `{ ok: true }`, no Brevo calls.
  - missing Origin → 403; `Origin: https://evil.example` → 403.
  - Brevo throws `BrevoError(500)` → 502 `{ error: 'We could not sign you up right now. Please try again later.' }`, response doesn't include Brevo's message.
  - 6th request from one IP within 15 minutes → 429 JSON `{ error: 'Too many requests. Please try again later.' }`.
  - `POST /api/confirm` valid token → 200 `{ ok: true }`, `updateContact(email, { CONFIRMED: true, CONFIRMED_AT: 'YYYY-MM-DD' })`; expired → 410 `{ error: 'expired' }`; invalid/missing → 400 `{ error: 'invalid' }`; Brevo 404 on update (contact deleted) → 400 `{ error: 'invalid' }`; Brevo 500 → 502.
  - `tests/throttle.test.js`: `allow('a')` true, then false within window, true after `windowMs`; different keys independent.
- [ ] **Step 2: Run** — expected FAIL.
- [ ] **Step 3: Implement** `throttle.js` (Map of key → timestamp; prune expired entries on each call), `same-origin.js`, `src/lib/validate-signup.js` exporting `validateSignup(body) -> { ok: true, data: { fullName, email, heardFrom, company } } | { ok: false, fields }` (plain functions: non-object body → all fields invalid; trims strings; lowercases email; email checked with a simple `/^[^\s@]+@[^\s@]+\.[^\s@]+$/` pattern and max 254 chars; non-string values are invalid, never coerced), `signup.js` (uses `validateSignup`; express-rate-limit `windowMs: 15 * 60_000, limit: 5, standardHeaders: 'draft-8', legacyHeaders: false` with JSON handler; limiter and origin check run before validation). Create one limiter inside `createSignupRouter` (so each test app gets a fresh one) and apply that same limiter to both routes: sign-up and confirm share the 5-per-15-minutes budget.
- [ ] **Step 4: Run** `npm test` and `npm run lint` — expected PASS.

### Task 8: Front-end form and confirmation notice

**Files:**
- Modify: `public/index.html` (form `name`/`autocomplete` attributes, honeypot, `<noscript>` note, status region, privacy line), `public/js/script.js`, `public/css/style.css` (+ `queries.css` if needed)
- Test: `tests/page.test.js` (extend)

**Interfaces:**
- Consumes: `POST /api/signup` and `POST /api/confirm` responses (Task 7).
- Produces: `initSignupForm()`, `initConfirmNotice()` in `script.js`.

- [ ] **Step 1: Extend the failing test**: inputs have `name="fullName"` (`autocomplete="name"`), `name="email"` (`autocomplete="email"`), select `name="heardFrom"`; honeypot `name="company"` inside a wrapper with `aria-hidden="true"`, `tabindex="-1"`, `autocomplete="off"`; a status element with `aria-live="polite"`; each field has a `[data-field-error="<name>"]` element linked via `aria-describedby`; `<noscript>` text present; the line `We only use your email to confirm your registration.` present; button has `type="submit"`.
- [ ] **Step 2: Run** — expected FAIL.
- [ ] **Step 3: Implement markup and styles** — honeypot visually hidden off-screen (not `display:none`); status message and field errors styled in the CTA palette (`#45260a` text, readable on the orange gradient); confirmation notice as a fixed banner at the top (`role="status"`, close button with `aria-label`).
- [ ] **Step 4: Implement `initSignupForm()`** — on submit: prevent default, clear errors, disable the button and set its text to `Signing up…`, `fetch('/api/signup', { method: 'POST', headers: { 'content-type': 'application/json' }, body })`; 200 → reset the form and show `Almost there! Check your inbox and click the button in our email to confirm your registration.`; 400 → show each `fields` message next to its field and focus the first invalid field; 429/502/network error → show the server's `error` or `Something went wrong. Please try again.`; always re-enable the button.
- [ ] **Step 5: Implement `initConfirmNotice()`** — if `?confirm=<token>` is present: remove it with `history.replaceState`, show the notice `Confirm your Omnifood registration` with a `Confirm` button; on click POST `{ token }` to `/api/confirm`; messages: 200 `You're confirmed. Welcome to Omnifood!`; 410 `This link has expired. Sign up again to get a new one.` (with a link to `#cta`); 400 `This link isn't valid.`; else `Something went wrong. Please try again.`
- [ ] **Step 6: Run** `npm test` and `npm run lint` — expected PASS.
- [ ] **Step 7: Browser check (with a fake Brevo)** — start the app from a scratch script that calls `createApp` with an in-memory fake Brevo (logs the confirm URL instead of sending) so the UI can be tested without real emails: submit empty and invalid forms (errors shown, focus moves), submit valid (success message), open the logged `?confirm=` link (notice → Confirm → success), reuse an expired/garbled token (error message). Check at 1440 and 390 widths; no console errors. Delete the scratch script and `.playwright-mcp/`.

### Task 9: Docs, security review and end-to-end check

**Files:**
- Create: `README.md` (what the project is, requirements, setup, `.env` names, Brevo dashboard setup, commands, testing with Gmail aliases, check spam folder)
- Modify: `CLAUDE.md` (final state: flow, routes, limits, known limits: in-memory limits, free sender address)

- [ ] **Step 1: Write `README.md`** — Brevo setup: create list "Omnifood sign-ups" (note its id → `BREVO_LIST_ID`); create attributes `HEARD_FROM` (text), `CONFIRMED` (boolean), `SIGNUP_DATE`, `CONFIRMED_AT` (date); verify the sender address (Senders & IP → Senders); create an API key (SMTP & API → API keys); generate `TOKEN_SECRET` with `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`.
- [ ] **Step 2: Run** `npm test`, `npm run lint`, `npm audit` — all green; report results.
- [ ] **Step 3: Run the `security-reviewer` subagent** on the whole project; fix confirmed findings; summarize to Chris.
- [ ] **Step 4: End-to-end with real Brevo (Chris)** — Chris fills `.env` and does the Brevo setup. Then sign up with a Gmail alias: contact appears in Brevo with `CONFIRMED` false; welcome email arrives (check spam); clicking the button opens the site, Confirm → contact shows `CONFIRMED` true and `CONFIRMED_AT`. Signing up again with the confirmed address sends nothing.
