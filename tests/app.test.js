import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/create-app.js';
import { loadConfig } from '../src/config.js';
import { testConfig, validEnv } from './helpers.js';

const app = createApp({ config: testConfig(), brevo: null });

describe('static site', () => {
  it('serves the page at /', async () => {
    const res = await request(app).get('/');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/html/);
    expect(res.text).toContain('<title>Omnifood</title>');
  });

  it('serves the stylesheets', async () => {
    const res = await request(app).get('/css/style.css');
    expect(res.status).toBe(200);
  });

  it('sends security headers with a CSP that allows Google Fonts but no third-party scripts', async () => {
    const res = await request(app).get('/');
    const csp = res.headers['content-security-policy'];
    expect(csp).not.toContain('unpkg.com');
    expect(csp).toContain('https://fonts.googleapis.com');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });

  it('serves Ionicons from its own server, not from unpkg', async () => {
    const page = await request(app).get('/');
    expect(page.text).not.toContain('unpkg.com');
    expect(page.text).toContain('/vendor/ionicons/ionicons/ionicons.esm.js');
    const script = await request(app).get('/vendor/ionicons/ionicons/ionicons.esm.js');
    expect(script.status).toBe(200);
    expect(script.headers['content-type']).toMatch(/javascript/);
    const icon = await request(app).get('/vendor/ionicons/ionicons/svg/flame-outline.svg');
    expect(icon.status).toBe(200);
  });

  it('only serves the Ionicons dist folder from /vendor', async () => {
    const res = await request(app).get('/vendor/ionicons/../package.json');
    expect(res.status).toBe(404);
  });

  it('lets Ionicons load its blob: script chunk', async () => {
    const res = await request(app).get('/');
    const scriptSrc = res.headers['content-security-policy'].split(';').find((d) => d.trim().startsWith('script-src '));
    expect(scriptSrc).toContain('blob:');
  });
});

describe('api fallback', () => {
  it('answers unknown /api routes with JSON 404', async () => {
    const res = await request(app).get('/api/nope');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'Not found' });
  });
});

describe('loadConfig', () => {
  it('throws when variables are missing', () => {
    expect(() => loadConfig({})).toThrow(/TOKEN_SECRET/);
  });

  it('throws when TOKEN_SECRET is shorter than 32 characters', () => {
    expect(() => loadConfig(validEnv({ TOKEN_SECRET: 'z'.repeat(31) }))).toThrow(/TOKEN_SECRET/);
  });

  it('refuses a JWT_SECRET equal to TOKEN_SECRET', () => {
    expect(() => loadConfig(validEnv({ JWT_SECRET: validEnv().TOKEN_SECRET }))).toThrow(/JWT_SECRET.*different/);
  });

  it('reads TRUST_PROXY as a small number of proxy hops, 0 by default', () => {
    expect(loadConfig(validEnv()).trustProxy).toBe(0);
    expect(loadConfig(validEnv({ TRUST_PROXY: '1' })).trustProxy).toBe(1);
    for (const bad of ['-1', '10', 'yes', '1.5']) expect(() => loadConfig(validEnv({ TRUST_PROXY: bad })), bad).toThrow(/TRUST_PROXY/);
  });

  it('returns the list id as a number', () => {
    const config = loadConfig(validEnv());
    expect(config.brevo.listId).toBe(7);
    expect(config.port).toBe(3000);
    expect(config.baseUrl).toBe('http://localhost:3000');
  });

  it('uses DATABASE_URL as the database url', () => {
    const config = loadConfig(validEnv());
    expect(config.databaseUrl).toBe('postgresql://user:pw@localhost:5432/omnifood');
  });

  it('prefers DATABASE_URL_POOLED when it is set', () => {
    const config = loadConfig(validEnv({ DATABASE_URL_POOLED: 'postgresql://pooled/omnifood' }));
    expect(config.databaseUrl).toBe('postgresql://pooled/omnifood');
  });

  it('throws when JWT_SECRET is missing', () => {
    const env = validEnv();
    delete env.JWT_SECRET;
    expect(() => loadConfig(env)).toThrow(/JWT_SECRET is missing/);
  });

  it('throws when JWT_SECRET is shorter than 32 characters', () => {
    expect(() => loadConfig(validEnv({ JWT_SECRET: 'z'.repeat(31) }))).toThrow(/JWT_SECRET must be at least 32 characters/);
  });

  it('returns the JWT secret', () => {
    expect(loadConfig(validEnv({ JWT_SECRET: 'k'.repeat(40) })).jwtSecret).toBe('k'.repeat(40));
  });

  it('throws when DATABASE_URL is missing', () => {
    const env = validEnv();
    delete env.DATABASE_URL;
    expect(() => loadConfig(env)).toThrow(/DATABASE_URL is missing/);
  });
});
