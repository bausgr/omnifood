// Guards for the admin API.
import { ACCESS_COOKIE, verifyAccessToken } from './tokens.js';

export const STAFF_ROLES = ['ADMIN'];

// 401 unless the request carries a valid access token AND the user still exists, is active and
// still has a staff role. The database check means a deactivation or role change applies at once
// instead of when the 15-minute token runs out; the role comes from the database, not the token.
export function requireAuth({ auth, config, now = Date.now }) {
  return async (req, res, next) => {
    const payload = verifyAccessToken(req.cookies?.[ACCESS_COOKIE], config.jwtSecret, now());
    const user = payload ? await auth.findUserById(payload.userId) : null;
    if (!user || !user.isActive || !STAFF_ROLES.includes(user.role)) {
      res.status(401).json({ error: 'Not signed in.' });
      return;
    }
    req.user = { id: user.id, name: user.name, email: user.email, role: user.role };
    next();
  };
}

// After requireAuth: only ADMIN may continue.
export function requireAdmin(req, res, next) {
  if (req.user?.role !== 'ADMIN') {
    res.status(403).json({ error: 'Administrators only.' });
    return;
  }
  next();
}
