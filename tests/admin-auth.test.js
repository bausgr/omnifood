import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { adminApp, adminClient, TEST_PASSWORD } from './admin-helpers.js';

const WRONG = { error: 'Incorrect email or password.' };

function cookies(res) {
  return res.headers['set-cookie'] ?? [];
}

describe('admin sign-in', () => {
  it('signs an admin in with httpOnly cookies and never returns the password hash', async () => {
    const { app } = adminApp();
    const client = await adminClient(app);
    const res = await client.login();
    expect(res.status).toBe(200);
    expect(res.body.user).toEqual({ id: 1, name: 'Ada Admin', email: 'admin@example.com', role: 'ADMIN' });
    expect(JSON.stringify(res.body)).not.toMatch(/hash|argon/i);
    const access = cookies(res).find((c) => c.startsWith('access_token='));
    const refresh = cookies(res).find((c) => c.startsWith('refresh_token='));
    expect(access).toMatch(/HttpOnly/i);
    expect(access).toMatch(/Path=\//);
    expect(access).toMatch(/SameSite=Lax/i);
    expect(refresh).toMatch(/HttpOnly/i);
    expect(refresh).toMatch(/Path=\/api\/admin\/auth/);
  });

  it('refuses an account that still has the retired VIEWER role', async () => {
    const client = await adminClient(adminApp().app);
    const res = await client.login('viewer@example.com');
    expect(res.status).toBe(401);
    expect(res.body.user).toBeUndefined();
  });

  it('answers every failure with the same 401', async () => {
    const client = await adminClient(adminApp().app);
    const bad = [
      await client.login('admin@example.com', { password: 'wrong-password-1' }),
      await client.login('nobody@example.com'),
      await client.login('inactive@example.com'),
      await client.login('customer@example.com'),
      await client.login('nopassword@example.com'),
    ];
    for (const res of bad) {
      expect(res.status).toBe(401);
      expect(res.body).toEqual(WRONG);
    }
  });

  it('ignores case and surrounding spaces in the email', async () => {
    const client = await adminClient(adminApp().app);
    expect((await client.login('  ADMIN@Example.com ')).status).toBe(200);
  });

  it('rejects malformed login bodies with 400', async () => {
    const client = await adminClient(adminApp().app);
    const bodies = [
      {},
      { email: 'admin@example.com' },
      { email: 5, password: 'x' },
      { email: 'admin@example.com', password: ['x'] },
      { email: `${'x'.repeat(300)}@e.com`, password: 'x' },
    ];
    for (const body of bodies) {
      const res = await client.post('/api/admin/auth/login', body);
      expect(res.status).toBe(400);
    }
  });

  it('only gives the refresh cookie an expiry with "remember me"', async () => {
    const session = await (await adminClient(adminApp().app)).login('admin@example.com');
    expect(cookies(session).find((c) => c.startsWith('refresh_token='))).not.toMatch(/Expires=/i);
    const remembered = await (await adminClient(adminApp().app)).login('admin@example.com', { remember: true });
    expect(cookies(remembered).find((c) => c.startsWith('refresh_token='))).toMatch(/Expires=/i);
  });
});

describe('admin session', () => {
  it('returns the signed-in user from /me and 401 without a session', async () => {
    const client = await adminClient(adminApp().app);
    expect((await client.get('/api/admin/auth/me')).status).toBe(401);
    await client.login();
    const me = await client.get('/api/admin/auth/me');
    expect(me.status).toBe(200);
    expect(me.body.user).toEqual({ id: 1, name: 'Ada Admin', email: 'admin@example.com', role: 'ADMIN' });
  });

  it('applies a deactivation at once, not when the access token expires', async () => {
    const { app, auth } = adminApp();
    const client = await adminClient(app);
    await client.login();
    auth.users[0].isActive = false;
    expect((await client.get('/api/admin/auth/me')).status).toBe(401);
  });

  it('reads the role from the database, not the token', async () => {
    const { app, auth } = adminApp();
    const client = await adminClient(app);
    await client.login('admin@example.com');
    expect((await client.get('/api/admin/auth/me')).body.user.role).toBe('ADMIN');
    auth.users[0].role = 'CUSTOMER';
    expect((await client.get('/api/admin/auth/me')).status).toBe(401);
  });

  it('rotates the refresh token, and a reused one ends every session of that user', async () => {
    const { app, auth } = adminApp();
    const client = await adminClient(app);
    const login = await client.login();
    const oldRefresh = cookies(login).find((c) => c.startsWith('refresh_token=')).split(';')[0];

    const refreshed = await client.post('/api/admin/auth/refresh', {});
    expect(refreshed.status).toBe(200);
    expect(auth.tokens.filter((t) => !t.revokedAt)).toHaveLength(1);
    expect(auth.tokens.filter((t) => t.revokedAt)).toHaveLength(1);

    // Replay the old cookie, as a thief would.
    const replay = await request(app)
      .post('/api/admin/auth/refresh')
      .set('Cookie', `${oldRefresh}; csrf_token=${client.csrf}`)
      .set('X-CSRF-Token', client.csrf)
      .send({});
    expect(replay.status).toBe(401);
    expect(auth.tokens.every((t) => t.revokedAt)).toBe(true);
    expect((await client.post('/api/admin/auth/refresh', {})).status).toBe(401);
  });

  it('answers 401 to refresh without a cookie, or for a user who may no longer sign in', async () => {
    const { app, auth } = adminApp();
    const client = await adminClient(app);
    expect((await client.post('/api/admin/auth/refresh', {})).status).toBe(401);
    await client.login();
    auth.users[0].isActive = false;
    expect((await client.post('/api/admin/auth/refresh', {})).status).toBe(401);
  });

  it('issues a new access token after the old one expired (15 minutes), keeping the session', async () => {
    const clock = { time: Date.now() };
    const { app } = adminApp({ clock });
    const client = await adminClient(app);
    await client.login();
    clock.time += 16 * 60_000;
    expect((await client.get('/api/admin/auth/me')).status).toBe(401);
    expect((await client.post('/api/admin/auth/refresh', {})).status).toBe(200);
    expect((await client.get('/api/admin/auth/me')).status).toBe(200);
  });

  it('refuses a refresh token after its 7 days', async () => {
    const clock = { time: Date.now() };
    const { app } = adminApp({ clock });
    const client = await adminClient(app);
    await client.login();
    clock.time += 8 * 24 * 3600_000;
    expect((await client.post('/api/admin/auth/refresh', {})).status).toBe(401);
  });

  it('logs out: revokes the refresh token and clears the session', async () => {
    const { app, auth } = adminApp();
    const client = await adminClient(app);
    await client.login();
    const res = await client.post('/api/admin/auth/logout', {});
    expect(res.status).toBe(204);
    expect(auth.tokens.every((t) => t.revokedAt)).toBe(true);
    expect((await client.get('/api/admin/auth/me')).status).toBe(401);
  });
});

describe('admin CSRF, limits and unknown paths', () => {
  it('refuses a login without the CSRF header, with a wrong one, and from a foreign origin', async () => {
    const client = await adminClient(adminApp().app);
    const body = { email: 'admin@example.com', password: TEST_PASSWORD };
    const login = () => client.agent.post('/api/admin/auth/login');
    expect((await login().send(body)).status).toBe(403);
    expect((await login().set('X-CSRF-Token', 'a'.repeat(43)).send(body)).status).toBe(403);
    expect((await login().set('X-CSRF-Token', client.csrf).set('Origin', 'http://evil.example').send(body)).status).toBe(403);
    expect((await login().set('X-CSRF-Token', client.csrf).set('Sec-Fetch-Site', 'cross-site').send(body)).status).toBe(403);
  });

  it('stops the 11th login attempt in 15 minutes with 429', async () => {
    const client = await adminClient(adminApp().app);
    for (let i = 0; i < 10; i += 1) {
      expect((await client.login('admin@example.com', { password: 'wrong-password-1' })).status).toBe(401);
    }
    const res = await client.login('admin@example.com', { password: 'wrong-password-1' });
    expect(res.status).toBe(429);
    expect(res.body.error).toMatch(/too many/i);
  });

  it('answers unknown admin API paths with a JSON 404', async () => {
    const res = await request(adminApp().app).get('/api/admin/nothing-here');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'Not found' });
  });
});
