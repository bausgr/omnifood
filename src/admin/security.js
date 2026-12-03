// Security headers, rate limits and CSRF protection for the page and for the admin area.
import crypto from 'node:crypto';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';

export const CSRF_COOKIE = 'csrf_token';
export const CSRF_HEADER = 'x-csrf-token';

const publicDirectives = {
  defaultSrc: ["'self'"],
  // Ionicons also starts a chunk from a blob: URL it creates itself.
  scriptSrc: ["'self'", 'blob:'],
  // Ionicons (served from /vendor/ionicons) injects <style> elements into its components,
  // so inline styles have to be allowed.
  styleSrc: ["'self'", 'https://fonts.googleapis.com', "'unsafe-inline'"],
  fontSrc: ["'self'", 'https://fonts.gstatic.com'],
  // Pictures uploaded on Vercel are served from Vercel Blob.
  imgSrc: ["'self'", 'data:', 'https://*.public.blob.vercel-storage.com'],
  // Ionicons fetches its SVG icons from our own server at runtime.
  connectSrc: ["'self'"],
  upgradeInsecureRequests: null,
};

// The public page's policy. Strict: no third-party scripts.
export function publicSecurityHeaders() {
  return helmet({ contentSecurityPolicy: { directives: publicDirectives } });
}

// The admin area's policy: the same, plus the Tailwind Play CDN script and blob: pictures (the
// preview of a file chosen in an upload box, before it is saved). Still no inline scripts (the
// admin pages keep their scripts in files).
export function adminSecurityHeaders() {
  return helmet({
    contentSecurityPolicy: {
      directives: {
        ...publicDirectives,
        scriptSrc: [...publicDirectives.scriptSrc, 'https://cdn.tailwindcss.com'],
        imgSrc: [...publicDirectives.imgSrc, 'blob:'],
      },
    },
  });
}

export function isAdminPath(path) {
  return path === '/admin' || path.startsWith('/admin/') || path === '/api/admin' || path.startsWith('/api/admin/');
}

// Cookies are Secure on every real host. Only loopback (local development over http) is exempt,
// besides NODE_ENV=production forcing Secure: a host that forgets NODE_ENV is still safe.
const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);
export function cookieSecure(req) {
  return process.env.NODE_ENV === 'production' || !LOOPBACK.has(req.hostname);
}

// Per-IP limiter answering 429 JSON (in-memory store: per process, see CLAUDE.md).
// skipSuccessful: only failed requests count (for sign-in, so a flood of wrong passwords is
// limited but normal use is not).
export function createLimiter({ windowMs, limit, skipSuccessful = false }) {
  return rateLimit({
    windowMs,
    limit,
    skipSuccessfulRequests: skipSuccessful,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (req, res) => {
      res.status(429).json({ error: 'Too many requests. Please try again later.' });
    },
  });
}

const CSRF_TOKEN_FORMAT = /^[A-Za-z0-9_-]{43}$/;

// Gives every visitor of /admin a CSRF token cookie, the sign-in page included. It is readable by
// the page script on purpose (double-submit): the script copies it into the X-CSRF-Token header.
export function issueCsrfCookie(req, res, next) {
  // Replace anything that is not the token format this server issues (for example a planted value).
  if (!CSRF_TOKEN_FORMAT.test(req.cookies?.[CSRF_COOKIE] ?? '')) {
    const token = crypto.randomBytes(32).toString('base64url');
    res.cookie(CSRF_COOKIE, token, {
      httpOnly: false,
      secure: cookieSecure(req),
      sameSite: 'lax',
      path: '/',
    });
    // Visible to the check below when this same request is state-changing.
    req.cookies = { ...req.cookies, [CSRF_COOKIE]: token };
  }
  next();
}

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function fromSameOrigin(req) {
  // Browsers send Sec-Fetch-Site on every request: refuse anything cross-site.
  const site = req.get('sec-fetch-site');
  if (site && site !== 'same-origin' && site !== 'none') return false;
  const origin = req.get('origin');
  if (!origin) return true;
  try {
    return new URL(origin).host === req.get('host');
  } catch {
    return false;
  }
}

function tokensMatch(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || !a || a.length !== b.length) return false;
  return crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
}

// State-changing requests need a same-origin request plus the double-submit token.
export function csrfProtection(req, res, next) {
  if (SAFE_METHODS.has(req.method)) return next();
  if (!fromSameOrigin(req) || !tokensMatch(req.get(CSRF_HEADER), req.cookies?.[CSRF_COOKIE])) {
    res.status(403).json({ error: 'Invalid or missing CSRF token. Reload the page and try again.' });
    return;
  }
  next();
}
