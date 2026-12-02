# Omnifood step 1: Node.js server, working navigation, responsive layout, sign-up with email confirmation

Date: 2026-12-02. Status: reviewed, waiting for Chris's approval.

## Intent

Omnifood is a portfolio project. Chris wants it to show his technical skills by growing in small steps from a static landing page into a dynamic Node.js + PostgreSQL site. This step turns the static page into a working single-page site served by Node.js. All header and hero links go to their sections, the layout works on every screen size, and the sign-up form registers people for real through Brevo.

Later steps (not this one): a PostgreSQL database that stores the site's texts and images, so the page becomes dynamic. Chris will give the database instructions later.

## Goals

1. Serve the site from a Node.js (Express) server.
2. Header nav, logo and hero buttons scroll smoothly to their sections.
3. Responsive layout from wide desktop down to small phones, with a mobile menu and a header that becomes sticky once the hero scrolls out of view.
4. The CTA sign-up form works:
   - the visitor's name, email and "where did you hear from us" are sent to the server;
   - the server adds them to Brevo as a contact (unconfirmed) so every sign-up shows on Brevo's Contacts page;
   - the server sends the visitor a welcome email through Brevo with a button/link to confirm the registration;
   - clicking it marks the contact as confirmed in Brevo and shows a confirmation message on the site.
5. Chris is not notified of sign-ups.

## Non-goals

- Footer links and social icons stay `href="#"` for now.
- No database yet; Brevo is the only store of sign-ups for this step.
- No deployment in this step (hosting is decided later). Keep the server stateless so it can move to Vercel later without a rewrite.
- No accounts or sign-in.

## Anti-goals (failure even if it "works")

- TypeScript, Tailwind or Vue: Chris ruled them out for this project. Plain JavaScript (ES modules) and the existing hand-written CSS only.
- Changing the desktop look of the page beyond what the fixes need.
- Leaking whether an email is already registered (same response for new and existing).
- Secrets in code or in the browser. The Brevo API key stays server-side in `.env`.
- Sending to made-up addresses while testing: Brevo really delivers, bounces can get the free account suspended. Test with real inboxes Chris controls (for example Gmail `+` aliases).

## Constraints

- Node 24 LTS (`engines`, `.nvmrc`; current LTS per Chris's global rules - Claude's call), npm, `package-lock.json` committed. Plain JS, ES modules.
- Brevo free plan: 300 emails per day, "Sent with Brevo" badge on emails.
- Chris's global rules: server-side validation (hand-written, no Zod - Chris's choice for this project), helmet, rate limit on the sign-up endpoint, ESLint, Vitest, WCAG 2.2 AA, `.env` never read by Claude (only `.env.example` with names).
- Approval before installs, git commits and anything else that changes state outside the approved file list.

## Approaches considered

Server:
1. **Express in plain JS (chosen).** Small server that serves the page and grows into API routes and Postgres later. Expected in a portfolio.
2. Node's built-in `http` module: shows fundamentals, but routing, body parsing and static files would be rebuilt by hand and later replaced.
3. Static dev server (Vite/serve): no backend to grow into.

Email platform (researched free tiers):
- **Brevo (chosen):** 300/day free, contact lists and custom attributes, transactional email API.
- Resend: best developer experience but 100/day and needs an own domain to email anyone else.
- Mailjet: similar to Brevo, less polished API. MailerSend/Postmark: too small. SendGrid: no free plan.

Confirmation flow:
1. **Own flow (chosen by Chris).** Contact is created at sign-up with `CONFIRMED = false`; we send our own welcome email with a signed confirmation link to our server; the link sets `CONFIRMED = true`. Every sign-up is visible in Brevo immediately.
2. Brevo's built-in double opt-in: less code, but contacts only appear in Brevo after they confirm, which Chris doesn't want.

## Design

### Project layout

```
package.json, .nvmrc, .env.example, .gitignore, eslint.config.js, vitest config (if needed)
public/                 the site (index.html, css/, img/, js/script.js) - moved from the root
src/app.js              createApp(): Express app (no listen), testable
src/server.js           imports createApp, listens on PORT (default 3000)
src/routes/signup.js    POST /api/signup, POST /api/confirm
src/lib/brevo.js        thin wrapper over Brevo's REST API using fetch (no SDK)
src/lib/token.js        sign/verify confirmation tokens
src/emails/welcome.js   HTML + plain-text welcome email
tests/                  Vitest + supertest; Brevo calls are mocked
content.md, CLAUDE.md   stay at the root
```

Scripts: `dev` (`node --watch src/server.js`), `start`, `test`, `lint`.

### Navigation (index.html, public/css, public/js/script.js)

- Sections get ids: `how`, `meals`, `testimonials`, `pricing`, `cta`.
- Header links: How it works → `#how`, Meals → `#meals`, Testimonials → `#testimonials`, Pricing → `#pricing`, Try for free → `#cta`. Logo → `#` (top).
- Hero: "Start eating well" → `#cta`; "Learn more ↓" → `#how`.
- Pricing buttons "Start eating well" and "See all recipes" are in-page too: pricing buttons → `#cta`; "See all recipes" stays `#` (no recipes page yet) - builder's call to leave.
- Smooth scrolling with `html { scroll-behavior: smooth }`; `scroll-margin-top` on sections so the sticky header doesn't cover headings.

### Responsive layout and header

- New `public/css/queries.css` loaded after `style.css`, breakpoints in `em` (around 84em, 75em, 59em, 44em, 34em; the exact values are the builder's call). Grids collapse from 4/3/2 columns to fewer; hero, testimonials, CTA and footer stack; root font-size scales down on smaller screens.
- Below ~59em the nav becomes a full-screen overlay opened by a menu button (`<button>` with `aria-expanded`, `aria-controls`, `aria-label`, ionicons `menu-outline`/`close-outline`). It closes on link click and on Escape; focus stays usable.
- Sticky header: an IntersectionObserver on the hero adds a `sticky` class to the body when the hero leaves the viewport; the header becomes fixed with a translucent background and shadow; the hero gets matching top margin to avoid a jump.
- `public/js/script.js` is plain JS, no framework, loaded with `defer`.

### Sign-up flow

Browser:
- The form keeps its fields and adds `name` attributes (`fullName`, `email`, `heardFrom`), `autocomplete` hints and a hidden honeypot field (`company`) to catch bots.
- `script.js` intercepts submit, posts JSON to `/api/signup` with `fetch`, disables the button while sending, and shows a message inside the CTA box: success ("Check your inbox to confirm your registration") or error, with per-field errors from the server. The message area is an `aria-live="polite"` region.
- The form needs JavaScript; a `<noscript>` note in the CTA says so. No form-encoded fallback (Claude's call: a no-JS path would need server-rendered messages, which comes naturally once the page is dynamic).
- One line under the button: "We only use your email to confirm your registration." No consent checkbox: the list isn't used for marketing in this step (Claude's call; revisit if newsletters are added).

Server, `POST /api/signup`:
1. Rate limit (for example 5 requests per 15 minutes per IP, in-memory store for this step; a Redis store comes with deployment).
2. Validation (plain JS): `fullName` 2-80 chars trimmed, `email` valid and lowercased, `heardFrom` one of the select's values. 400 with field errors otherwise. Honeypot filled → pretend success, do nothing.
3. Same-origin check on `Origin` header (no cookies are involved, so no CSRF token is needed).
4. Brevo: look up the email (Claude's call, so a stranger can't overwrite or spam a real contact):
   - not found → create the contact in the Omnifood list with `FIRSTNAME`, `LASTNAME` (split from the full name), `HEARD_FROM`, `CONFIRMED = false`, `SIGNUP_DATE`, then send the welcome email;
   - found, not confirmed → change nothing, resend the welcome email (new token);
   - found, confirmed → change nothing, send nothing.
   Existing contacts' details are never overwritten from the form.
5. A second in-memory limit per email address (1 welcome email per 10 minutes) on top of the per-IP limit, so the form can't flood one inbox. Both move to Redis when the site is deployed.
6. Respond `200 { ok: true }` in all three cases. Brevo errors → logged server-side, `502` with a generic message.

Confirmation token (no database):
- `base64url(payload).base64url(HMAC-SHA256(payload, TOKEN_SECRET))`, payload `{ email, exp }`, valid 48 hours; compared with `crypto.timingSafeEqual`. `TOKEN_SECRET` ≥ 32 chars.

Confirming takes a real click (Claude's call: mail scanners like Outlook Safe Links open every link, which would confirm people automatically):
- The email link is `BASE_URL/?confirm=<token>` - a plain page load that changes nothing.
- `script.js` sees `confirm` in the query string, cleans the URL with `history.replaceState`, and shows a notice at the top of the page: "Confirm your Omnifood registration" with a "Confirm" button. Scanners don't run JavaScript, so they never reach the button.
- The button posts `{ token }` to `POST /api/confirm` (same Origin check and rate limit as sign-up). Valid → set `CONFIRMED = true` and `CONFIRMED_AT` on the Brevo contact, `200`. Expired → `410`; invalid → `400`; Brevo error → `502`. The notice then shows the matching message. Confirming twice is harmless.

Welcome email:
- Built in our code (not a Brevo template), so the content is visible in the repo. Subject "Welcome to Omnifood - please confirm your registration". Greeting by first name, two lines on what Omnifood is, an orange `#e67e22` "Confirm my registration" button, the same link as plain text below it, a note that the link expires in 48 hours and that they can ignore the email if they didn't sign up. Table-based inline-styled HTML plus a plain-text part. Names are HTML-escaped.
- Link base comes from `BASE_URL` (e.g. `http://localhost:3000` locally).

Brevo setup (Chris does this in the dashboard, documented in a short README section):
- Create the list "Omnifood sign-ups"; note its id.
- Create contact attributes `HEARD_FROM` (text), `CONFIRMED` (boolean), `SIGNUP_DATE` and `CONFIRMED_AT` (date).
- Verify a sender email address.
- Create an API key.

Environment (`.env.example`, names only): `PORT`, `BASE_URL`, `TOKEN_SECRET`, `BREVO_API_KEY`, `BREVO_LIST_ID`, `BREVO_SENDER_EMAIL`, `BREVO_SENDER_NAME`.

### Security

- helmet with a CSP that allows Google Fonts and unpkg (ionicons) only; no inline scripts in the page (move any to `script.js`).
- JSON and form bodies limited to a few KB.
- Errors never echo Brevo responses or the API key.
- `npm audit` after installs.

### Tests and checks

- Vitest + supertest on `createApp()` with the Brevo module mocked: validation errors, honeypot, success response, same response for existing contacts, Brevo failure → 502, the three existing-contact cases, per-email limit, token sign/verify/expiry/tampering, `/api/confirm` responses, Origin check, rate limit 429.
- ESLint (flat config, recommended rules).
- Manual: browser check at desktop and phone widths (screenshots), one real sign-up with a Gmail alias, confirm link, contact visible in Brevo with `CONFIRMED` true.

## Left to the builder

- Exact breakpoint values and how each section stacks, as long as the desktop look stays the same.
- Wording of on-page messages and the email copy beyond what's above.
- Whether `vitest.config.js` is needed.
- Order of implementation.

## Decided by Chris after the review

- Sender: a verified free address (Gmail/Outlook) for now. Test emails may land in spam; a domain can be verified in Brevo later with no code change (only `BREVO_SENDER_EMAIL`). The README says to check the spam folder when testing.
- No git in this step; the repo gets set up later. (This doc then lives uncommitted in `docs/superpowers/specs/`.)

## Changes during the build (after review)

- Welcome email is HTML only: Brevo accepts one body type per request. The confirm link appears as a button and as visible text.
- Honeypot field is `hp_check` (not `company`, which browser autofill can fill).
- Names allow only letters, spaces, hyphens, apostrophes and dots, so no links or phishing text reach the email.
- Email limits: per inbox 1 per 10 minutes and 3 per 48 hours (Gmail aliases count as one inbox); 200 per day across all visitors.
- Confirm has its own per-IP limit (same settings as sign-up), so form mistakes don't block the confirm click.
- Brevo requests time out after 8 seconds.

## Calls Claude made (check these)

- Node 24 instead of 22.
- Existing emails: never overwritten; unconfirmed get the email again, confirmed get nothing; plus a per-email limit.
- Confirmation needs a button click on the site (protects against mail scanners auto-confirming).
- No no-JavaScript fallback for the form; no consent checkbox, one line on how the email is used.
