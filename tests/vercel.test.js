import fs from 'node:fs';
import express from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { adminSecurityHeaders, publicSecurityHeaders } from '../src/admin/security.js';
import { createImageChecker } from '../src/admin/images.js';
import { renderBlocks } from '../src/lib/blocks.js';
import { blobImagePath } from '../src/lib/image-url.js';
import { loadConfig } from '../src/config.js';

const BLOB = 'https://abc123xyz.public.blob.vercel-storage.com';
const vercelJson = JSON.parse(fs.readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));

// The CDN answers static files without Express, so vercel.json must carry the same headers helmet sets.
async function helmetHeaders(middleware) {
  const app = express();
  app.use(middleware);
  app.get('/', (req, res) => res.send('x'));
  const res = await request(app).get('/');
  return Object.fromEntries(Object.entries(res.headers).filter(([key]) => !['content-type', 'content-length', 'etag', 'date', 'connection', 'keep-alive'].includes(key)));
}
const fromVercelJson = (source) =>
  Object.fromEntries(vercelJson.headers.find((entry) => entry.source === source).headers.map(({ key, value }) => [key, value]));

describe('vercel.json headers', () => {
  it('match the helmet headers of the admin pages', async () => {
    const expected = await helmetHeaders(adminSecurityHeaders());
    expect(fromVercelJson('/admin')).toEqual(expected);
    expect(fromVercelJson('/admin/:path*')).toEqual(expected);
  });

  it('match the helmet headers of the public pages', async () => {
    expect(fromVercelJson('/((?!admin|api/).*)')).toEqual(await helmetHeaders(publicSecurityHeaders()));
  });
});

describe('Vercel Blob picture URLs', () => {
  it('recognises a public Blob URL by its exact shape', () => {
    expect(blobImagePath(`${BLOB}/img/logos/ab12cd34.png`)).toBe('img/logos/ab12cd34.png');
    for (const bad of [
      `${BLOB}/other/ab.png`,
      `${BLOB}/img/../x.png`,
      `${BLOB}/img//x.png`,
      `${BLOB}/img/logos/a.png?x=1`,
      `${BLOB}/img/logos/a.png#f`,
      'http://abc.public.blob.vercel-storage.com/img/a.png',
      'https://evil.example/img/a.png',
      'https://abc.public.blob.vercel-storage.com.evil.example/img/a.png',
      'https://user@abc.public.blob.vercel-storage.com/img/a.png',
      '',
      null,
    ]) {
      expect(blobImagePath(bad)).toBeNull();
    }
  });

  it('are accepted by the image checker inside the right folder only', () => {
    const images = createImageChecker({ publicDir: 'does-not-matter' });
    expect(images.isValid(`${BLOB}/img/logos/ab.png`, ['img/logos/'])).toBe(true);
    expect(images.isValid(`${BLOB}/img/meals/ab.png`, ['img/logos/'])).toBe(false);
    expect(images.isValid(`${BLOB}/img/logos/ab.html`, ['img/logos/'])).toBe(false);
  });

  it('are used as they are by the page renderer', () => {
    const html = renderBlocks.gallery({ gallery: [{ imageUrl: `${BLOB}/img/gallery/ab.jpg` }] });
    expect(html).toContain(`src="${BLOB}/img/gallery/ab.jpg"`);
  });
});

describe('uploads on Vercel (Blob token set)', () => {
  beforeEach(() => {
    vi.spyOn(console, 'info').mockImplementation(() => {});
  });

  it('send the picture to Blob and return its URL', async () => {
    const put = vi.fn(async (pathname) => ({ url: `${BLOB}/${pathname}` }));
    vi.doMock('@vercel/blob', () => ({ put }));
    const { createUploadRouter } = await import('../src/admin/uploads.js');
    const app = express();
    app.use('/up', createUploadRouter({ publicDir: 'unused', signedIn: (req, res, next) => ((req.user = { id: 1 }), next()), blobToken: 'tok' }));
    const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32)]);
    const res = await request(app).post('/up/gallery').set('Content-Type', 'image/png').send(png);
    expect(res.status).toBe(201);
    expect(res.body.path).toMatch(/^https:\/\/abc123xyz\.public\.blob\.vercel-storage\.com\/img\/gallery\/[0-9a-f]{16}\.png$/);
    expect(put).toHaveBeenCalledWith(expect.stringMatching(/^img\/gallery\//), expect.any(Buffer), expect.objectContaining({ access: 'public', token: 'tok', contentType: 'image/png' }));
    vi.doUnmock('@vercel/blob');
  });
});

describe('loadConfig on Vercel', () => {
  const base = {
    BASE_URL: 'https://omnifood.example',
    TOKEN_SECRET: 'a'.repeat(32),
    JWT_SECRET: 'b'.repeat(32),
    BREVO_API_KEY: 'k',
    BREVO_LIST_ID: '2',
    BREVO_SENDER_EMAIL: 'a@example.com',
    BREVO_SENDER_NAME: 'Omnifood',
    DATABASE_URL: 'postgres://x',
  };

  it('trusts one proxy hop unless TRUST_PROXY says otherwise', () => {
    expect(loadConfig({ ...base, VERCEL: '1' }).trustProxy).toBe(1);
    expect(loadConfig({ ...base, VERCEL: '1', TRUST_PROXY: '2' }).trustProxy).toBe(2);
    expect(loadConfig(base).trustProxy).toBe(0);
  });

  it('uses the deployment address on a Preview when BASE_URL is unset, never on Production', () => {
    const noBase = { ...base, BASE_URL: undefined };
    expect(loadConfig({ ...noBase, VERCEL_ENV: 'preview', VERCEL_URL: 'omnifood-git-x.vercel.app' }).baseUrl).toBe('https://omnifood-git-x.vercel.app');
    expect(() => loadConfig({ ...noBase, VERCEL_ENV: 'production', VERCEL_URL: 'omnifood.vercel.app' })).toThrow(/BASE_URL is missing/);
    expect(loadConfig({ ...base, VERCEL_ENV: 'preview', VERCEL_URL: 'omnifood-git-x.vercel.app' }).baseUrl).toBe('https://omnifood.example');
  });

  it('passes the Blob token through, empty when unset', () => {
    expect(loadConfig({ ...base, BLOB_READ_WRITE_TOKEN: ' tok ' }).blobToken).toBe('tok');
    expect(loadConfig(base).blobToken).toBe('');
  });
});

describe('vercel.json redirects', () => {
  // The CDN serves /admin without a redirect, so the relative script paths of the page would break.
  it('sends /admin to /admin/', () => {
    expect(vercelJson.redirects).toContainEqual({ source: '/admin', destination: '/admin/', permanent: false });
  });
});
