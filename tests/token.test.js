import { describe, it, expect } from 'vitest';
import { signToken, verifyToken } from '../src/lib/token.js';

const secret = 's'.repeat(43);
const now = Date.UTC(2026, 11, 2, 12, 0, 0);
const HOURS_48 = 48 * 3600_000;

describe('confirmation tokens', () => {
  it('round-trips the email', () => {
    const token = signToken('ana@example.com', secret, { now });
    expect(verifyToken(token, secret, { now })).toEqual({ ok: true, email: 'ana@example.com' });
  });

  it('is still valid at exactly 48 hours', () => {
    const token = signToken('ana@example.com', secret, { now });
    expect(verifyToken(token, secret, { now: now + HOURS_48 }).ok).toBe(true);
  });

  it('expires after 48 hours', () => {
    const token = signToken('ana@example.com', secret, { now });
    expect(verifyToken(token, secret, { now: now + HOURS_48 + 1 })).toEqual({ ok: false, reason: 'expired' });
  });

  it('rejects a changed payload', () => {
    const [, sig] = signToken('ana@example.com', secret, { now }).split('.');
    const forged = Buffer.from(JSON.stringify({ email: 'eve@example.com', exp: now + HOURS_48 })).toString('base64url');
    expect(verifyToken(`${forged}.${sig}`, secret, { now })).toEqual({ ok: false, reason: 'invalid' });
  });

  it('rejects a changed signature', () => {
    const token = signToken('ana@example.com', secret, { now });
    const last = token.at(-1) === 'A' ? 'B' : 'A';
    expect(verifyToken(token.slice(0, -1) + last, secret, { now })).toEqual({ ok: false, reason: 'invalid' });
  });

  it('rejects a token signed with another secret', () => {
    const token = signToken('ana@example.com', 'o'.repeat(43), { now });
    expect(verifyToken(token, secret, { now })).toEqual({ ok: false, reason: 'invalid' });
  });

  it('rejects a signature of a different length without throwing', () => {
    const [payload] = signToken('ana@example.com', secret, { now }).split('.');
    expect(verifyToken(`${payload}.abc`, secret, { now })).toEqual({ ok: false, reason: 'invalid' });
  });

  it.each([[''], ['abc'], [null], [undefined], [42], ['a.b.c'], ['.'], ['x.y']])('rejects malformed input %j', (input) => {
    expect(verifyToken(input, secret, { now })).toEqual({ ok: false, reason: 'invalid' });
  });

  it('rejects a correctly signed payload that is not JSON', () => {
    const token = signToken('ana@example.com', secret, { now });
    // Re-sign a non-JSON payload with the real secret through the public API is impossible,
    // so build one by hand with the same HMAC scheme.
    return import('node:crypto').then(({ createHmac }) => {
      const payload = Buffer.from('not json').toString('base64url');
      const sig = createHmac('sha256', secret).update(payload).digest('base64url');
      expect(token).toContain('.');
      expect(verifyToken(`${payload}.${sig}`, secret, { now })).toEqual({ ok: false, reason: 'invalid' });
    });
  });
});
