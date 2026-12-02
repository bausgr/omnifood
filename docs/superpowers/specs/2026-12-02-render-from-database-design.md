# Render the page from the database: design

Approved by Chris on 2026-12-02 (design given in chat; he chose "keep the current content as backup").

## Intent

The page's logos, steps, diets, recipes, testimonials, gallery and pricing now live in PostgreSQL (see `2026-12-02-database-design.md`). This step makes the served page use them, so the rows are the real source and a later admin area can edit them. Visitors must never see an error because of the database.

## Goals / non-goals / anti-goals

- Goals: the 7 database-driven blocks of `/` are rendered from the database; if the database fails or a block's table is empty, the page shows today's content unchanged.
- Non-goals: hero text, section headings, the "5,000+ recipes" heading, the six hero customer photos, sign-up form, footer and contact details stay in the HTML; no admin/editing UI; no new API routes.
- Anti-goals: no flash of empty sections (no client-side fetching); no inline scripts (CSP); no unescaped database text in HTML; the database being down must not slow every request noticeably.

## Approaches considered

- **Markers in `index.html` + server-side replacement (chosen):** the HTML keeps today's content (the backup); each database block sits between `<!-- db:name -->` and `<!-- /db:name -->`; Express swaps the block for the rendered database version. Smallest change to the page and existing tests; the backup is literally the current page.
- Template placeholders with the fallback rendered from `prisma/seed-data.ts`: no content duplicated in the HTML, but the page is no longer readable as static HTML and the rendering path for fallback and database must be identical code. Rejected: bigger change, same result.
- Client-side fetch of a JSON API and DOM building in `script.js`: empty sections until it loads, worse for SEO and for no-JS visitors. Rejected.

## Decisions

- New `src/lib/content.js`: `createContentSource(prisma, { ttlMs = 60_000, now })` → `{ load(): Promise<Content> }`. Queries run in parallel, ordered by `sort_order`; testimonials only `is_shown = true`, with the customer's name and avatar; recipes with their diet titles. Result is cached for `ttlMs`; if a load fails the previous cached value (even if stale) is used, otherwise the error propagates to the caller.
- New `src/lib/render-page.js`: `createPageRenderer({ html, content })` → `{ render(): Promise<string> }`. For each block: if the content for it is non-empty, replace what is between its markers with the rendered HTML (same structure and classes as today's markup); otherwise leave the backup. If `content.load()` throws, log `Page content failed: <error name>` and return the HTML unchanged.
- Blocks (marker names): `features` (logos strip), `steps`, `diets`, `meals`, `testimonials`, `gallery`, `plans`, `plan-features`. `diets` is the "Works with any diet" list inside the meals grid; `meals` are the recipe cards. The page's `html` is read once at startup (`public/index.html`); the marker comments stay in the served HTML (harmless).
- Rendering rules: every database string goes through the existing `escapeHtml` in `src/lib/escape.js`. `**bold**` in pricing attributes → `<strong>` after escaping. Steps alternate text/image by index (even: text then image; odd: image then text). Image paths become `/<path>` (root-relative; today's markup uses relative `img/...` which equals this at `/`). Price shown as `$` + whole number when the cents are `00`, else with cents. Pricing plan class: `pricing-plan--<slug of title>` (Starter, Complete). Diet tag class: `tag--<slug of title>`; the base `.tag` gets a neutral background in `style.css` so diets without a coloured modifier still look right. Alt texts (my call): logos `<name> logo`; steps `Omnifood app: <title>`; recipes `<title>`; testimonials `Photo of customer <name>`; gallery unchanged (`Photo of beautifully arranged food`). Rating shown as stored (`4.9`), count in brackets, NutriScore with `&reg;` as today.
- Routing: `GET /` and `GET /index.html` are answered by the renderer (`Content-Type: text/html`, same security headers); everything else stays on `express.static`. `createApp({ …, content })` gets an optional `content` (a `{ load }`); when absent, `/` is served from the static file, as before (existing tests keep working). `server.js` builds the real source from the Prisma client it already creates.

## What's left to the builder

Exact markup per block (copy from `public/index.html`), where the markers go, test names, and the small CSS tweak.
