import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { adminApp, adminClient } from './admin-helpers.js';

const adminDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'admin');
const jsDir = path.join(adminDir, 'js');
const pages = fs.readdirSync(adminDir).filter((name) => name.endsWith('.html'));
const scripts = fs.readdirSync(jsDir, { recursive: true }).filter((name) => name.endsWith('.js'));
const read = (...parts) => fs.readFileSync(path.join(adminDir, ...parts), 'utf8');

const counts = { features: 3, steps: 3, diets: 6, recipes: 9, testimonials: 4, gallery: 12, plans: 2, planFeatures: 6 };

describe('admin pages: markup rules', () => {
  it('has the sign-in page and the dashboard', () => {
    expect(pages).toContain('index.html');
    expect(pages).toContain('dashboard.html');
  });

  it.each(pages)('%s has no inline script, no inline event handler and loads Tailwind before its config', (page) => {
    const html = read(page);
    // The admin CSP allows no inline scripts: every <script> needs a src.
    expect(html.match(/<script(?![^>]*\bsrc=)[^>]*>/gi) ?? []).toEqual([]);
    expect(html).not.toMatch(/\son[a-z]+\s*=/i);
    expect(html).toMatch(/<title>[^<]+<\/title>/);
    expect(html).toMatch(/<html lang="en"/);
    expect(html).toMatch(/name="viewport"/);
    const cdn = html.indexOf('https://cdn.tailwindcss.com');
    const config = html.indexOf('js/tailwind-config.js');
    expect(cdn).toBeGreaterThan(-1);
    expect(config).toBeGreaterThan(cdn);
  });

  it.each(pages.filter((page) => page !== 'index.html'))('%s is a signed-in page with the shell slots and a toast region', (page) => {
    const html = read(page);
    expect(html).toMatch(/<body[^>]*data-page="[a-z-]+"/);
    expect(html).toMatch(/<body[^>]*class="[^"]*\binvisible\b/);
    expect(html).toContain('id="sidebar-slot"');
    expect(html).toContain('id="header-slot"');
    expect(html).toContain('id="toast"');
  });

  it('every signed-in page marks a data-page that the sidebar knows', () => {
    const known = [...read('js', 'nav.js').matchAll(/page: '([a-z-]+)'/g)].map((match) => match[1]);
    for (const page of pages.filter((name) => name !== 'index.html')) {
      expect(known, page).toContain(/data-page="([a-z-]+)"/.exec(read(page))[1]);
    }
  });

  it('every sidebar link points at an existing page', () => {
    const hrefs = [...read('js', 'nav.js').matchAll(/href: '([a-z-]+\.html)'/g)].map((match) => match[1]);
    expect(hrefs.length).toBeGreaterThanOrEqual(9);
    for (const href of hrefs) expect(pages, href).toContain(href);
  });

  it('every relative import in the admin scripts points at an existing file', () => {
    for (const script of scripts) {
      const source = read('js', script);
      for (const [, target] of source.matchAll(/from '(\.[^']+)'/g)) {
        expect(fs.existsSync(path.join(jsDir, path.dirname(script), target)), `${script} imports ${target}`).toBe(true);
      }
    }
  });

  it('the Tailwind config script sets the brand palette', () => {
    const config = read('js', 'tailwind-config.js');
    expect(config).toContain('tailwind.config');
    expect(config).toMatch(/brand/);
  });
});

describe('admin pages: how they are served', () => {
  it.each(['/admin/', '/admin/dashboard.html'])('serves %s with the admin policy and a CSRF cookie', async (url) => {
    const res = await request(adminApp().app).get(url);
    expect(res.status).toBe(200);
    const csp = res.headers['content-security-policy'];
    expect(csp).toContain('https://cdn.tailwindcss.com');
    expect(csp.split(';').find((part) => part.trim().startsWith('script-src '))).not.toContain("'unsafe-inline'");
    expect(res.headers['set-cookie'].join(';')).toMatch(/csrf_token=/);
  });

  it('serves the admin scripts', async () => {
    const res = await request(adminApp().app).get('/admin/js/auth.js');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/javascript/);
  });
});

describe('GET /api/admin/stats', () => {
  it('needs a session', async () => {
    const { app } = adminApp({ store: { counts: async () => counts } });
    expect((await request(app).get('/api/admin/stats')).status).toBe(401);
  });

  it('gives the item count of every block to a signed-in ADMIN', async () => {
    for (const email of ['admin@example.com']) {
      const { app } = adminApp({ store: { counts: async () => counts } });
      const client = await adminClient(app);
      await client.login(email);
      const res = await client.get('/api/admin/stats');
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ counts });
    }
  });
});
