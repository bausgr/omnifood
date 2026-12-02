// Admin sign-in: POST /login, /refresh, /logout and GET /me, mounted at /api/admin/auth.
import express from 'express';
import { requireAuth, STAFF_ROLES } from './middleware.js';
import { verifyPassword } from './passwords.js';
import { cookieSecure } from './security.js';
import {
  ACCESS_COOKIE,
  ACCESS_TTL_SECONDS,
  REFRESH_COOKIE,
  newRefreshToken,
  hashRefreshToken,
  refreshExpiry,
  signAccessToken,
  wasRemembered,
} from './tokens.js';

const REFRESH_COOKIE_PATH = '/api/admin/auth';
const INVALID_LOGIN = 'Incorrect email or password.';
const SESSION_ENDED = 'Session expired. Please sign in again.';

function cookieBase(req) {
  return { httpOnly: true, secure: cookieSecure(req), sameSite: 'lax' };
}

function setAuthCookies(req, res, accessToken, refresh, remember) {
  res.cookie(ACCESS_COOKIE, accessToken, { ...cookieBase(req), path: '/', maxAge: ACCESS_TTL_SECONDS * 1000 });
  // Without "remember me" the refresh cookie ends with the browser session (the stored expiry
  // still limits it to 7 days).
  res.cookie(REFRESH_COOKIE, refresh.token, {
    ...cookieBase(req),
    path: REFRESH_COOKIE_PATH,
    ...(remember ? { expires: refresh.expiresAt } : {}),
  });
}

function clearAuthCookies(req, res) {
  res.clearCookie(ACCESS_COOKIE, { ...cookieBase(req), path: '/' });
  res.clearCookie(REFRESH_COOKIE, { ...cookieBase(req), path: REFRESH_COOKIE_PATH });
}

// Returns { email, password, remember } or null when the body is not a usable login.
function readLogin(body) {
  if (!body || typeof body !== 'object') return null;
  const { email, password, remember } = body;
  if (typeof email !== 'string' || typeof password !== 'string') return null;
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail.includes('@') || cleanEmail.length > 254) return null;
  if (password.length < 1 || password.length > 200) return null;
  if (remember !== undefined && typeof remember !== 'boolean') return null;
  return { email: cleanEmail, password, remember: remember === true };
}

function publicUser(user) {
  return { id: user.id, name: user.name, email: user.email, role: user.role };
}

export function createAuthRouter({ auth, config, now = Date.now }) {
  const router = express.Router();

  async function startSession(req, res, user, remember) {
    const { token, hash } = newRefreshToken();
    const expiresAt = refreshExpiry(now(), remember);
    await auth.saveRefreshToken({ userId: user.id, tokenHash: hash, expiresAt, createdAt: new Date(now()) });
    setAuthCookies(req, res, signAccessToken(user, config.jwtSecret, now()), { token, expiresAt }, remember);
  }

  router.post('/login', async (req, res) => {
    const login = readLogin(req.body);
    if (!login) {
      res.status(400).json({ error: 'Enter a valid email and password.' });
      return;
    }
    const user = await auth.findUserByEmail(login.email);
    // Always run argon2 (against a dummy hash when there is no user), so the response time does
    // not reveal which emails exist.
    const passwordOk = await verifyPassword(user?.passwordHash ?? null, login.password);
    // One message for an unknown email, a wrong password and a user who may not sign in.
    if (!user || !passwordOk || !user.isActive || !STAFF_ROLES.includes(user.role)) {
      res.status(401).json({ error: INVALID_LOGIN });
      return;
    }
    await startSession(req, res, user, login.remember);
    res.json({ user: publicUser(user) });
  });

  async function endSession(req, res) {
    clearAuthCookies(req, res);
    res.status(401).json({ error: SESSION_ENDED });
  }

  router.post('/refresh', async (req, res) => {
    const cookie = req.cookies?.[REFRESH_COOKIE];
    const stored = typeof cookie === 'string' && cookie ? await auth.findRefreshToken(hashRefreshToken(cookie)) : null;

    if (!stored) return endSession(req, res);
    if (stored.revokedAt) {
      // A revoked token was used again: possible theft, so end every session of this user.
      await auth.revokeAllRefreshTokens(stored.userId);
      return endSession(req, res);
    }
    if (stored.expiresAt.getTime() < now()) return endSession(req, res);

    const { user } = stored;
    if (!user.isActive || !STAFF_ROLES.includes(user.role)) {
      await auth.revokeRefreshToken(hashRefreshToken(cookie));
      return endSession(req, res);
    }

    // Rotate. The revoke is conditional, so of two concurrent refreshes with the same token only
    // one wins; the other counts as reuse.
    const won = await auth.revokeRefreshToken(hashRefreshToken(cookie));
    if (!won) {
      await auth.revokeAllRefreshTokens(stored.userId);
      return endSession(req, res);
    }
    await startSession(req, res, user, wasRemembered(stored.createdAt, stored.expiresAt));
    res.json({ ok: true });
  });

  router.post('/logout', async (req, res) => {
    const cookie = req.cookies?.[REFRESH_COOKIE];
    if (typeof cookie === 'string' && cookie) await auth.revokeRefreshToken(hashRefreshToken(cookie));
    clearAuthCookies(req, res);
    res.status(204).end();
  });

  router.get('/me', requireAuth({ auth, config, now }), (req, res) => {
    res.json({ user: publicUser(req.user) });
  });

  return router;
}
