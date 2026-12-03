import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/create-app.js';
import { testConfig } from './helpers.js';
import { adminApp, adminClient } from './admin-helpers.js';

function directive(csp, name) {
  return csp.split(';').map((part) => part.trim()).find((part) => part.startsWith(`${name} `)) ?? '';
}

describe('admin security headers', () => {
  it('lets /admin load the Tailwind CDN but no inline or eval scripts', async () => {
    // (A missing /admin file would get Express's own 404 page and its own CSP; the real admin
    // pages are checked in admin-pages.test.js.)
    const res = await request(adminApp().app).get('/api/admin/auth/me');
    const script = directive(res.headers['content-security-policy'], 'script-src');
    expect(script).toContain('https://cdn.tailwindcss.com');
    expect(script).not.toContain("'unsafe-inline'");
    expect(script).not.toContain("'unsafe-eval'");
  });

  it('keeps the public page policy free of the Tailwind CDN', async () => {
    const res = await request(adminApp().app).get('/');
    const csp = res.headers['content-security-policy'];
    expect(csp).not.toContain('tailwindcss');
    expect(directive(csp, 'script-src')).toBe("script-src 'self' blob:");
  });

  it('sends the admin policy on the admin API too, with no-store caching', async () => {
    const res = await request(adminApp().app).get('/api/admin/auth/me');
    expect(res.headers['content-security-policy']).toContain('https://cdn.tailwindcss.com');
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('gives /admin pages and the admin API a 43-character CSRF cookie', async () => {
    const { app } = adminApp();
    for (const url of ['/admin/anything', '/api/admin/auth/me']) {
      const res = await request(app).get(url);
      expect(res.headers['set-cookie'].join(';')).toMatch(/csrf_token=[A-Za-z0-9_-]{43}(;|$)/);
    }
  });

  it('replaces a CSRF cookie in any other format', async () => {
    const res = await request(adminApp().app).get('/admin/anything').set('Cookie', 'csrf_token=planted');
    expect(res.headers['set-cookie'].join(';')).toMatch(/csrf_token=[A-Za-z0-9_-]{43}/);
  });

  it('does not set cookies on the public page', async () => {
    const res = await request(adminApp().app).get('/');
    expect(res.headers['set-cookie']).toBeUndefined();
  });

  it('mounts nothing under /api/admin without an admin option', async () => {
    const app = createApp({ config: testConfig(), brevo: null });
    const res = await request(app).post('/api/admin/auth/login').send({});
    expect(res.status).toBe(404);
  });
});

describe('Secure cookies (review M1)', () => {
  const hostOf = (app, host) => request(app).get('/api/admin/auth/me').set('Host', host);

  it('marks the CSRF cookie Secure on any real host, even when NODE_ENV is not set', async () => {
    const res = await hostOf(adminApp().app, 'omnifood.example.com');
    expect(res.headers['set-cookie'].join(';')).toMatch(/csrf_token=[^;]+;.*Secure/i);
  });

  it('leaves it plain on localhost so local development over http keeps working', async () => {
    for (const host of ['localhost:3100', '127.0.0.1:3100']) {
      const res = await hostOf(adminApp().app, host);
      expect(res.headers['set-cookie'].join(';'), host).not.toMatch(/Secure/i);
    }
  });

  it('marks the sign-in cookies Secure on a real host', async () => {
    const { app } = adminApp();
    const first = await hostOf(app, 'omnifood.example.com');
    const csrf = /csrf_token=([^;]+)/.exec(first.headers['set-cookie'].join(';'))[1];
    const res = await request(app)
      .post('/api/admin/auth/login')
      .set('Host', 'omnifood.example.com')
      .set('Origin', 'http://omnifood.example.com')
      .set('Cookie', `csrf_token=${csrf}`)
      .set('X-CSRF-Token', csrf)
      .send({ email: 'admin@example.com', password: 'correct-horse-12' });
    expect(res.status).toBe(200);
    const cookies = res.headers['set-cookie'].filter((c) => /^(access_token|refresh_token)=/.test(c));
    expect(cookies).toHaveLength(2);
    for (const cookie of cookies) expect(cookie).toMatch(/Secure/i);
  });
});

describe('proxy setting and login limit (review M2)', () => {
  it('trusts no proxy by default and the configured number of hops when TRUST_PROXY is set', () => {
    expect(createApp({ config: testConfig(), brevo: null }).get('trust proxy')).toBe(false);
    expect(createApp({ config: testConfig({ trustProxy: 1 }), brevo: null }).get('trust proxy')).toBe(1);
  });

  it('does not count successful sign-ins against the login limit', async () => {
    const client = await adminClient(adminApp().app);
    for (let i = 0; i < 12; i += 1) expect((await client.login()).status).toBe(200);
  });
});
