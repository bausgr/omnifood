import { describe, it, expect } from 'vitest';
import jwt from 'jsonwebtoken';
import { hashPassword, verifyPassword } from '../src/admin/passwords.js';
import {
  signAccessToken,
  verifyAccessToken,
  newRefreshToken,
  hashRefreshToken,
  refreshExpiry,
  wasRemembered,
} from '../src/admin/tokens.js';

const secret = 's'.repeat(32);

describe('passwords', () => {
  it('hashes with argon2id and verifies the right password only', async () => {
    const hash = await hashPassword('correct horse battery');
    expect(hash).toMatch(/^\$argon2id\$/);
    expect(await verifyPassword(hash, 'correct horse battery')).toBe(true);
    expect(await verifyPassword(hash, 'wrong password')).toBe(false);
  });

  it('returns false without throwing when there is no stored hash', async () => {
    expect(await verifyPassword(null, 'anything')).toBe(false);
  });

  it('returns false for a malformed stored hash', async () => {
    expect(await verifyPassword('not-a-hash', 'anything')).toBe(false);
  });
});

describe('access tokens', () => {
  it('round-trips the user id', () => {
    const token = signAccessToken({ id: 12, role: 'ADMIN' }, secret);
    expect(verifyAccessToken(token, secret)).toEqual({ userId: 12 });
  });

  it('rejects an expired token (15 minutes)', () => {
    const now = Date.now();
    const token = signAccessToken({ id: 1, role: 'ADMIN' }, secret, now);
    expect(verifyAccessToken(token, secret, now + 14 * 60_000)).toEqual({ userId: 1 });
    expect(verifyAccessToken(token, secret, now + 16 * 60_000)).toBeNull();
  });

  it('rejects a token signed with another secret', () => {
    const token = signAccessToken({ id: 1, role: 'ADMIN' }, 'o'.repeat(32));
    expect(verifyAccessToken(token, secret)).toBeNull();
  });

  it('rejects a token whose payload was changed', () => {
    const [header, payload, signature] = signAccessToken({ id: 1, role: 'VIEWER' }, secret).split('.');
    const edited = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(payload, 'base64url')), sub: '2' })).toString('base64url');
    expect(verifyAccessToken(`${header}.${edited}.${signature}`, secret)).toBeNull();
  });

  it('rejects a token for another audience and garbage input', () => {
    const foreign = jwt.sign({ role: 'ADMIN' }, secret, { subject: '1', expiresIn: 60, algorithm: 'HS256' });
    expect(verifyAccessToken(foreign, secret)).toBeNull();
    expect(verifyAccessToken('nonsense', secret)).toBeNull();
    expect(verifyAccessToken(undefined, secret)).toBeNull();
  });
});

describe('refresh token lifetime', () => {
  it('lasts 7 days, or 30 with remember-me', () => {
    const now = Date.UTC(2026, 11, 2);
    expect(refreshExpiry(now, false).getTime() - now).toBe(7 * 24 * 3600_000);
    expect(refreshExpiry(now, true).getTime() - now).toBe(30 * 24 * 3600_000);
  });

  it('tells from the stored dates whether remember-me was chosen', () => {
    const created = new Date(Date.UTC(2026, 11, 2));
    expect(wasRemembered(created, refreshExpiry(created.getTime(), false))).toBe(false);
    expect(wasRemembered(created, refreshExpiry(created.getTime(), true))).toBe(true);
  });
});

describe('refresh tokens', () => {
  it('stores only the hash of the cookie value', () => {
    const { token, hash } = newRefreshToken();
    expect(token).toHaveLength(43);
    expect(hash).toBe(hashRefreshToken(token));
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('creates a different token every time', () => {
    expect(newRefreshToken().token).not.toBe(newRefreshToken().token);
  });
});
