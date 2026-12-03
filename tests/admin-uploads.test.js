import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { sniffImageType } from '../src/admin/uploads.js';
import { adminApp, adminClient } from './admin-helpers.js';

// Smallest byte strings that start like each supported picture.
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32)]);
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(32)]);
const GIF = Buffer.concat([Buffer.from('GIF89a'), Buffer.alloc(32)]);
const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBP'), Buffer.alloc(32)]);

let publicDir;
beforeEach(() => {
  publicDir = fs.mkdtempSync(path.join(os.tmpdir(), 'omnifood-uploads-'));
  vi.spyOn(console, 'info').mockImplementation(() => {});
});
afterEach(() => {
  fs.rmSync(publicDir, { recursive: true, force: true });
  vi.restoreAllMocks();
});

async function signedIn() {
  const { app } = adminApp({ publicDir });
  const client = await adminClient(app);
  await client.login();
  const upload = (section, body, type = 'image/png') =>
    client.agent.post(`/api/admin/uploads/${section}`).set('X-CSRF-Token', client.csrf).set('Content-Type', type).send(body);
  return { app, client, upload };
}

describe('sniffImageType', () => {
  it('knows the four supported pictures by their first bytes', () => {
    expect([PNG, JPEG, GIF, WEBP].map(sniffImageType)).toEqual(['png', 'jpg', 'gif', 'webp']);
  });

  it('refuses SVG, HTML, text and a file that is too short', () => {
    for (const bad of ['<svg xmlns="http://www.w3.org/2000/svg"></svg>', '<html><script>alert(1)</script></html>', 'plain text here, long enough', 'GIF']) {
      expect(sniffImageType(Buffer.from(bad))).toBeNull();
    }
  });
});

describe('POST /api/admin/uploads/:section', () => {
  it.each([
    ['features', 'img/logos/', PNG, 'image/png', 'png'],
    ['steps', 'img/app/', JPEG, 'image/jpeg', 'jpg'],
    ['recipes', 'img/meals/', WEBP, 'image/webp', 'webp'],
    ['gallery', 'img/gallery/', GIF, 'image/gif', 'gif'],
    ['users', 'img/users/', PNG, 'image/png', 'png'],
  ])('saves a %s picture in its own folder under a random name', async (section, folder, bytes, type, extension) => {
    const { upload } = await signedIn();
    const res = await upload(section, bytes, type);
    expect(res.status).toBe(201);
    expect(res.body.path).toMatch(new RegExp(`^${folder}[0-9a-f]{16}\\.${extension}$`));
    expect(fs.readFileSync(path.join(publicDir, res.body.path)).equals(bytes)).toBe(true);
  });

  it('decides the type from the bytes, not from what the browser says', async () => {
    const { upload } = await signedIn();
    const res = await upload('features', JPEG, 'image/png');
    expect(res.status).toBe(201);
    expect(res.body.path.endsWith('.jpg')).toBe(true);
  });

  it('refuses bytes that are not a supported picture, even when the type header says image', async () => {
    const { upload } = await signedIn();
    for (const bad of [Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>'), Buffer.from('<?php echo 1; ?> padding padding')]) {
      const res = await upload('features', bad, 'image/png');
      expect(res.status).toBe(415);
    }
    expect(fs.existsSync(path.join(publicDir, 'img'))).toBe(false);
  });

  it('refuses a content type that is not a picture, and an empty body', async () => {
    const { upload } = await signedIn();
    expect((await upload('features', PNG, 'image/svg+xml')).status).toBe(415);
    expect((await upload('features', PNG, 'text/html')).status).toBe(415);
    expect((await upload('features', Buffer.alloc(0), 'image/png')).status).toBe(415);
  });

  it('refuses more than 4 MB with a readable message', async () => {
    const { upload } = await signedIn();
    const res = await upload('features', Buffer.concat([PNG, Buffer.alloc(4 * 1024 * 1024)]));
    expect(res.status).toBe(413);
    expect(res.body.error).toMatch(/4 MB/);
  });

  it.each(['nope', '..', '../features', '__proto__', 'constructor', 'img%2Flogos'])('answers 404 for the section %j and writes nothing', async (section) => {
    const { upload } = await signedIn();
    const res = await upload(section, PNG);
    expect(res.status).toBe(404);
    expect(fs.existsSync(path.join(publicDir, 'img'))).toBe(false);
  });

  it('needs a signed-in administrator and the CSRF header', async () => {
    const { app } = adminApp({ publicDir });
    const anonymous = await adminClient(app);
    const send = (client, withCsrf) => {
      const req = client.agent.post('/api/admin/uploads/features').set('Content-Type', 'image/png');
      return (withCsrf ? req.set('X-CSRF-Token', client.csrf) : req).send(PNG);
    };
    expect((await send(anonymous, true)).status).toBe(401);
    await anonymous.login();
    expect((await send(anonymous, false)).status).toBe(403);
    expect((await send(anonymous, true)).status).toBe(201);
    expect((await request(app).post('/api/admin/uploads/features').set('Content-Type', 'image/png').send(PNG)).status).toBe(403);
  });

  it('logs who uploaded what size, never the file name', async () => {
    const { upload } = await signedIn();
    await upload('gallery', PNG);
    const line = JSON.parse(console.info.mock.calls.at(-1)[0]);
    expect(line).toMatchObject({ audit: 'image.upload', actor: 1, section: 'gallery', bytes: PNG.length });
    expect(JSON.stringify(line)).not.toMatch(/\.png/);
  });
});
