import { describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/create-app.js';
import { contentFromSeed, testConfig } from './helpers.js';

function appWith(content) {
  return createApp({ config: testConfig(), brevo: null, users: null, content });
}

function editedContent() {
  const content = contentFromSeed();
  content.recipes[0].title = 'Moussaka Deluxe';
  return { load: vi.fn(async () => content) };
}

describe('home page from the database', () => {
  it.each(['/', '/index.html', '/?confirm=abc'])('serves %s rendered from the content source', async (url) => {
    const res = await request(appWith(editedContent())).get(url);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/text\/html; charset=utf-8/);
    expect(res.headers['cache-control']).toBe('no-cache');
    expect(res.text).toContain('Moussaka Deluxe');
    expect(res.text).not.toContain('Japanese Gyozas');
    expect(res.text).toContain('<title>Omnifood</title>');
  });

  it('keeps the security headers on the rendered page', async () => {
    const res = await request(appWith(editedContent())).get('/');
    expect(res.headers['content-security-policy']).toContain("default-src 'self'");
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });

  it('answers 200 with the backup page when the database fails', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const failing = { load: vi.fn(async () => Promise.reject(new Error('db down'))) };
    const res = await request(appWith(failing)).get('/');
    expect(res.status).toBe(200);
    expect(res.text).toContain('Japanese Gyozas');
    spy.mockRestore();
  });

  it('still serves stylesheets and images as static files', async () => {
    const app = appWith(editedContent());
    expect((await request(app).get('/css/style.css')).status).toBe(200);
    expect((await request(app).get('/img/hero.png')).status).toBe(200);
  });

  it('serves the static page when no content source is given', async () => {
    const res = await request(appWith(undefined)).get('/');
    expect(res.status).toBe(200);
    expect(res.text).toContain('Japanese Gyozas');
  });
});
