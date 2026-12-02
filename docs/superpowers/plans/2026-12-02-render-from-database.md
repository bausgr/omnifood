# Render the Page from the Database Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Serve `/` with the logos, steps, diets, recipes, testimonials, gallery and pricing rendered from PostgreSQL, falling back to the current HTML content whenever the database fails or a table is empty.

**Architecture:** `public/index.html` keeps today's content and gets marker comments around each repeated block. `src/lib/content.js` loads and caches the rows; `src/lib/blocks.js` renders each block to HTML (pure functions); `src/lib/render-page.js` swaps rendered blocks between the markers or leaves the backup. `createApp` answers `GET /` and `/index.html` with the renderer when given a `content` source.

**Tech Stack:** Express 5, Prisma 7 client (`src/db.ts`), plain JS, Vitest + supertest.

**Spec:** `docs/superpowers/specs/2026-12-02-render-from-database-design.md` (schema and seed content: `2026-12-02-database-design.md`).

## Global Constraints

- Project rules: plain JS ES modules for the app, hand-written CSS, no inline scripts or `on*=` (CSP, tested), no new dependencies.
- Never read `.env*`. Ask Chris before any `prisma migrate` / `prisma db` command (none are needed here: no schema change).
- Every database string is escaped with `escapeHtml` from `src/lib/escape.js`; the only markup built from data is `**bold**` → `<strong>` (after escaping).
- Visitors never see an error because of the database: failures are logged as `Page content failed: <error name>` only (no messages, no emails).
- Tests never touch the database (fake Prisma / fake content source).
- No git repo: skip commit steps.
- Markers wrap only the repeated items, never their wrapper element: `<!-- db:NAME -->` … `<!-- /db:NAME -->` with NAME in `features`, `steps`, `diets`, `meals`, `testimonials`, `gallery`, `plans`, `plan-features`.

## Review Focus

1. Database text containing `<script>`, quotes or `&` is escaped everywhere (Task 2).
2. One empty table → only that block keeps its backup, the others still render from the database (Task 3).
3. Database fails: stale cached content is used if there is any, otherwise the page is the HTML unchanged, status 200 (Tasks 1 and 4).
4. Many simultaneous requests on a cold or expired cache cause one database load, not one each (Task 1).
5. Odd rows: a testimonial with no avatar, a recipe with no diets, a price of `399.5`, a plan attribute of `""` → no crash and sensible markup (Task 2).

---

## Content shape (used by Tasks 2-5)

```
Content = {
  features:     { name, logoUrl }[]
  steps:        { title, description, imageUrl }[]
  diets:        { title }[]
  recipes:      { title, imageUrl, calories: number, nutriscore: number, rating: string, ratingCount: number, dietTitles: string[] }[]
  testimonials: { description, customerName, avatarUrl: string | null }[]
  gallery:      { imageUrl }[]
  plans:        { title, price: string, subtitle: string | null, attributes: string[] }[]
  planFeatures: { icon, title, description }[]
}
```

All arrays are ordered by `sort_order`. `price` and `rating` are strings (Prisma `Decimal` → `String(value)`).

### Task 1: Content source with cache

**Files:**
- Create: `src/lib/content.js`, `tests/content.test.js`

**Interfaces:**
- Produces: `createContentSource(prisma, { ttlMs = 60_000, now = Date.now } = {}): { load(): Promise<Content> }`.
  - Queries (all `orderBy: { sortOrder: 'asc' }`, run in parallel): `feature`, `howItWorksStep`, `dietType`, `recipe` (include `dietTypes: { include: { dietType: true } }`; `dietTitles` follow the diet `sortOrder`), `testimonial` (`where: { isShown: true }`, include `customer`), `testimonialImage`, `pricing`, `pricingFeature`. `plans[].attributes` come from the JSON column (non-array → `[]`).
  - Cache: a value younger than `ttlMs` is returned without queries; concurrent `load()` calls while a load is running share one promise; if a load fails and an older value exists it is returned (stale), otherwise the error is thrown and nothing is cached.

- [ ] **Step 1:** Write failing tests in `tests/content.test.js` with a fake Prisma (each model's `findMany` is a `vi.fn`): maps rows to the Content shape exactly (assert on `plans[0]` with a Decimal-like `{ toString: () => '399' }` price → `'399'`, a recipe with two diets → `dietTitles` `['Vegan','Paleo']`, a testimonial's `customerName`/`avatarUrl` from `customer`); asks only for shown testimonials and orders by `sortOrder`; second `load()` within `ttlMs` makes no new queries (`findMany` call counts unchanged); after `ttlMs` (injected `now`) it queries again; 5 concurrent `load()` calls cause one `findMany` per model; a failing reload after expiry returns the stale value; a failing first load rejects and the next `load()` tries again.
- [ ] **Step 2:** Run `npx vitest run tests/content.test.js`. Expected: FAIL (module not found).
- [ ] **Step 3:** Implement `src/lib/content.js` per Interfaces.
- [ ] **Step 4:** Run the file again. Expected: all pass.

### Task 2: Block renderers

**Files:**
- Create: `src/lib/blocks.js`, `tests/blocks.test.js`, `tests/helpers.js` addition `contentFromSeed(): Content` (maps `prisma/seed-data.ts` exports to the Content shape; testimonials join to `users` by `customerEmail`)

**Interfaces:**
- Consumes: `escapeHtml(value: unknown): string` from `src/lib/escape.js`; Content shape above.
- Produces in `src/lib/blocks.js`: `renderBlocks: Record<'features'|'steps'|'diets'|'meals'|'testimonials'|'gallery'|'plans'|'plan-features', (content: Content) => string>` and `blockHasData(name: string, content: Content): boolean` (true when the block's source array is non-empty; `meals` uses `recipes`, `plan-features` uses `planFeatures`). Each renderer returns the markup of the repeated items only, in the structure and classes of today's `public/index.html` section (read the section and copy its markup).

Rules (decided, see spec): image path → `/` + path; `steps` alternate by index (even: text box then image box, odd: image box then text box; `step-number` is the zero-padded index+1); `diets` items are `list-item` with the `checkmark-outline` icon; `meals` use `tag tag--<slug(title)>` per diet title, `<strong>` around calories, NutriScore and rating, `&reg;` as today; `plans` use class `pricing-plan--<slug(title)>`, price `$` + `399` (whole when cents are `00`, else two decimals), attribute `**x**` → `<strong>x</strong>` after escaping, an attribute `""` renders the `close-outline` spacer `<li>` without a `<span>`, each plan ends with the `Start eating well` button to `#cta`; `testimonials` omit the `<img>` when `avatarUrl` is null; alt texts: logos `<name> logo`, steps `Omnifood app: <title>`, recipes `<title>`, testimonials `Photo of customer <name>`, gallery `Photo of beautifully arranged food`. `slug(title)` = lowercase, non-alphanumerics → `-`, trimmed of `-`.

- [ ] **Step 1:** Write failing `tests/blocks.test.js`:
  - **Golden test** per block: render with `contentFromSeed()`, then compare to the matching region of today's `public/index.html` (the region between that block's first and last element, i.e. take the text of the current static markup of the block) after normalizing both: collapse whitespace, remove whitespace between tags, drop every `alt="…"` attribute, strip the leading `/` from `src="/img/` (→ `src="img/`). Expected: equal. (Today's HTML has no markers yet, so slice by the known element class of each block; Task 3 adds markers and may switch the slice to them.)
  - Escaping: a recipe titled `<script>alert(1)</script> & "x"` and a testimonial customer name `O'Brien <b>` produce no `<script`/`<b>` and contain the escaped forms.
  - `**2 meals** per day` → `<strong>2 meals</strong> per day`; `<b>**x**` → escaped `<b>` plus `<strong>x</strong>`.
  - Price `'399.5'` → `$399.50`; `'649.00'` → `$649`.
  - Testimonial with `avatarUrl: null` has no `<img`; recipe with `dietTitles: []` has an empty `meal-tags` div; a diet title without CSS (`Keto`) gets `tag--keto`.
  - `blockHasData('meals', { …, recipes: [] })` is false; true with one recipe.
- [ ] **Step 2:** Run `npx vitest run tests/blocks.test.js`. Expected: FAIL.
- [ ] **Step 3:** Implement `src/lib/blocks.js` (small private helpers for `slug`, image URL and the bold markup are fine).
- [ ] **Step 4:** Run the file. Expected: all pass. Fix the code, not the golden test, if it differs (except the normalized differences listed).

### Task 3: Markers in the page, page renderer, neutral tag

**Files:**
- Modify: `public/index.html` (markers only), `public/css/style.css` (`.tag` gets `background-color: #dee2e6;` placed before the `.tag--*` rules)
- Create: `src/lib/render-page.js`, `tests/render-page.test.js`

**Interfaces:**
- Consumes: `renderBlocks`, `blockHasData` (Task 2); `content.load()` shape (Task 1).
- Produces: `createPageRenderer({ html: string, content: { load(): Promise<Content> } }): { render(): Promise<string> }`.
  - For each marker pair in `html`: if `blockHasData(name, loaded)` the text between the markers is replaced by `renderBlocks[name](loaded)` (markers stay); otherwise it is left as is. Unknown marker names are ignored.
  - If `content.load()` rejects: `console.error('Page content failed:', error?.name ?? 'Error')` and return `html` unchanged.

- [ ] **Step 1:** Add the eight marker pairs to `public/index.html` around the repeated items (see Global Constraints; for `steps` the six step children inside the second `.container.grid` of `#how`; for `meals` the two `.meal` divs; for `diets` the nine `<li class="list-item">`; `features` the five logo images; `testimonials` the four figures; `gallery` the twelve figures; `plans` the two plans; `plan-features` the four `.feature` divs). Change no other character. Run `npm test`: the existing page tests must still pass.
- [ ] **Step 2:** Write failing `tests/render-page.test.js` using the real `public/index.html` and a fake content source built from `contentFromSeed()` with edited values: a changed recipe title appears in the output and the old title (`Japanese Gyozas`) does not; the output keeps the hero heading, footer and form; an empty `gallery` array leaves the 12 backup gallery images while other blocks render the edited data (Review Focus 2); `load()` rejecting returns the original HTML exactly and logs `Page content failed: Error` without the error message (spy on `console.error`); output has no unreplaced difference when content equals the seed (the rendered page, normalized as in Task 2, equals the original normalized).
- [ ] **Step 3:** Run `npx vitest run tests/render-page.test.js`. Expected: FAIL.
- [ ] **Step 4:** Implement `src/lib/render-page.js` (regex over `<!-- db:(name) -->([\s\S]*?)<!-- /db:\1 -->`, replacement via a function so `$` in data is not interpreted).
- [ ] **Step 5:** Add the `.tag` background to `style.css`. Run `npx vitest run`. Expected: all pass.

### Task 4: Serve `/` from the renderer

**Files:**
- Modify: `src/app.js`, `src/server.js`, `tests/app.test.js` (or a new `tests/page-render.test.js`)

**Interfaces:**
- Consumes: `createPageRenderer` (Task 3), `createContentSource` (Task 1), `createPrisma` (`src/db.ts`).
- Produces: `createApp({ config, brevo, users, content, now, ipLimit })`: when `content` is given, `GET /` and `GET /index.html` (registered before `express.static`) respond `200`, `Content-Type: text/html; charset=utf-8`, `Cache-Control: no-cache`, with `await renderer.render()`; the renderer reads `public/index.html` once when the app is created. Without `content`, behaviour is unchanged. `server.js` creates one Prisma client, shared by the users store and `createContentSource(prisma)`.

- [ ] **Step 1:** Write failing supertest tests with a fake content source: `GET /` returns the edited recipe title from the fake; `GET /?confirm=abc` and `GET /index.html` also do; the CSP and `x-content-type-options` headers are present; a rejecting `load()` still answers `200` with the backup page containing `Japanese Gyozas` (Review Focus 3); `GET /css/style.css` and `/img/hero.png` are still served statically; `createApp` without `content` still serves `/` with `<title>Omnifood</title>`.
- [ ] **Step 2:** Run them. Expected: FAIL.
- [ ] **Step 3:** Implement in `src/app.js` and `src/server.js`.
- [ ] **Step 4:** Run `npm test`, `npm run lint`, `npm run typecheck`. Expected: all green.

### Task 5: Check in the browser, docs, final verification

**Files:**
- Modify: `CLAUDE.md`, `README.md`

- [ ] **Step 1:** Start the dev server (`npm run dev`, port from Chris's `.env`). With the browser pane, load the page and confirm: all sections show and icons render; compare a screenshot of the meals, testimonials, pricing sections against the static page (run a scratch server without `content` on another port, delete it after). Then ask Chris before changing a database row for a visible check (e.g. rename a recipe title, then restore it); with his go-ahead, confirm the change appears within ~60 s (or after restarting the server) and is restored. Stop the servers.
- [ ] **Step 2:** Update CLAUDE.md (page is rendered from the database with markers and fallback, `src/lib/content.js`/`blocks.js`/`render-page.js`, the 60 s cache, what stays static, the `.tag` neutral background, "keep the HTML backup in sync when content changes") and README (feature bullet, layout list).
- [ ] **Step 3:** Run `npm run typecheck`, `npm run lint`, `npm test`, `npm audit`; report each result (the 3 known Prisma-CLI `effect` findings are expected). Run the `security-reviewer` subagent on the new files and report its findings.
