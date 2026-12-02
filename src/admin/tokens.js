// Admin sign-in tokens. The access token is a short-lived HS256 JWT; the refresh token is a
// random value of which only the SHA-256 is stored (see the refresh_tokens table).
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';

export const ACCESS_COOKIE = 'access_token';
export const REFRESH_COOKIE = 'refresh_token';
export const ACCESS_TTL_SECONDS = 15 * 60;

const ISSUER = 'omnifood-admin';
const AUDIENCE = 'omnifood-admin-api';

export function signAccessToken(user, secret, now = Date.now()) {
  return jwt.sign({ role: user.role, iat: Math.floor(now / 1000) }, secret, {
    subject: String(user.id),
    expiresIn: ACCESS_TTL_SECONDS,
    algorithm: 'HS256',
    issuer: ISSUER,
    audience: AUDIENCE,
  });
}

// Returns { userId } or null for a missing, expired, tampered or foreign token.
export function verifyAccessToken(token, secret, now = Date.now()) {
  if (!token) return null;
  try {
    const payload = jwt.verify(token, secret, {
      algorithms: ['HS256'],
      issuer: ISSUER,
      audience: AUDIENCE,
      clockTimestamp: Math.floor(now / 1000),
    });
    const userId = Number(payload.sub);
    return Number.isInteger(userId) && userId > 0 ? { userId } : null;
  } catch {
    return null;
  }
}

const DAY_MS = 24 * 60 * 60 * 1000;
const REFRESH_DAYS = 7;
const REFRESH_DAYS_REMEMBER = 30;

export function refreshExpiry(now, remember) {
  return new Date(now + (remember ? REFRESH_DAYS_REMEMBER : REFRESH_DAYS) * DAY_MS);
}

// Remember-me is implied when the stored token lives longer than the short lifetime.
export function wasRemembered(createdAt, expiresAt) {
  return expiresAt.getTime() - createdAt.getTime() > REFRESH_DAYS * DAY_MS + 60_000;
}

export function hashRefreshToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function newRefreshToken() {
  const token = crypto.randomBytes(32).toString('base64url');
  return { token, hash: hashRefreshToken(token) };
}
