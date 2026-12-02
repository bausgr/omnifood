// Signed confirmation tokens: base64url(JSON {email, exp}) + "." + base64url(HMAC-SHA256).
// No database needed: the signature proves we issued the token.
import { createHmac, timingSafeEqual } from 'node:crypto';

const DEFAULT_TTL_MS = 48 * 3600_000;
const INVALID = Object.freeze({ ok: false, reason: 'invalid' });

function sign(payload, secret) {
  return createHmac('sha256', secret).update(payload).digest('base64url');
}

export function signToken(email, secret, { now = Date.now(), ttlMs = DEFAULT_TTL_MS } = {}) {
  const payload = Buffer.from(JSON.stringify({ email, exp: now + ttlMs })).toString('base64url');
  return `${payload}.${sign(payload, secret)}`;
}

export function verifyToken(token, secret, { now = Date.now() } = {}) {
  if (typeof token !== 'string') return { ...INVALID };
  const parts = token.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) return { ...INVALID };
  const [payload, signature] = parts;

  const expected = Buffer.from(sign(payload, secret));
  const given = Buffer.from(signature);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return { ...INVALID };

  let data;
  try {
    data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  } catch {
    return { ...INVALID };
  }
  if (typeof data?.email !== 'string' || typeof data?.exp !== 'number') return { ...INVALID };
  if (now > data.exp) return { ok: false, reason: 'expired' };
  return { ok: true, email: data.email };
}
