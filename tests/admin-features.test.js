import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { createAdminStore } from '../src/admin/store.js';
import { createPageRenderer } from '../src/lib/render-page.js';
import { contentFromSeed, fakeUsers, testConfig } from './helpers.js';
import { adminApp, adminClient, fakeAuthStore, fakePrisma } from './admin-helpers.js';

const featureRows = () => [
  { id: 1, name: 'Forbes', logoUrl: 'img/logos/forbes.png', sortOrder: 1 },
  { id: 2, name: 'TechCrunch', logoUrl: 'img/logos/techcrunch.png', sortOrder: 2 },
  { id: 3, name: 'Business Insider', logoUrl: 'img/logos/business-insider.png', sortOrder: 3 },
];

function setup() {
  const prisma = fakePrisma({ feature: featureRows() });
  const { app, content, auth } = adminApp({ store: createAdminStore(prisma) });
  return { app, content, auth, prisma };
}

async function signedIn(app, email = 'admin@example.com') {
  const client = await adminClient(app);
  await client.login(email);
  return client;
}

describe('/api/admin/features: access', () => {
  it('needs a session for every method', async () => {
    const { app } = setup();
    const client = await adminClient(app);
    expect((await client.get('/api/admin/features')).status).toBe(401);
    expect((await client.post('/api/admin/features', { name: 'X', logoUrl: 'img/logos/forbes.png' })).status).toBe(401);
    expect((await client.delete('/api/admin/features/1')).status).toBe(401);
  });
});

describe('/api/admin/features: editing', () => {
  it('lists, creates, edits, reorders and deletes, clearing the page cache after each write', async () => {
    const { app, content } = setup();
    const client = await signedIn(app);

    const list = await client.get('/api/admin/features');
    expect(list.body.items.map((item) => item.name)).toEqual(['Forbes', 'TechCrunch', 'Business Insider']);

    const created = await client.post('/api/admin/features', { name: ' Wired ', logoUrl: 'img/logos/forbes.png' });
    expect(created.status).toBe(201);
    expect(created.body.item).toMatchObject({ id: 4, name: 'Wired', sortOrder: 4 });

    const edited = await client.patch('/api/admin/features/4', { name: 'Wired UK' });
    expect(edited.status).toBe(200);
    expect(edited.body.item).toMatchObject({ name: 'Wired UK', logoUrl: 'img/logos/forbes.png' });

    expect((await client.put('/api/admin/features/order', { ids: [4, 1, 2, 3] })).status).toBe(204);
    const afterOrder = await client.get('/api/admin/features');
    expect(afterOrder.body.items.map((item) => item.id)).toEqual([4, 1, 2, 3]);

    expect((await client.delete('/api/admin/features/4')).status).toBe(204);
    expect(content.invalidate).toHaveBeenCalledTimes(4);
  });

  it('answers 400 with field messages for a bad name or logo', async () => {
    const { app, prisma, content } = setup();
    const client = await signedIn(app);
    const res = await client.post('/api/admin/features', { name: '   ', logoUrl: 'img/logos/nope.png' });
    expect(res.status).toBe(400);
    expect(Object.keys(res.body.fields).sort()).toEqual(['logoUrl', 'name']);
    expect(prisma.feature.create).not.toHaveBeenCalled();
    expect(content.invalidate).not.toHaveBeenCalled();
  });

  // Review Focus 1
  it('refuses a logo that points outside public/img or at a file that is not an image', async () => {
    const { app, prisma } = setup();
    const client = await signedIn(app);
    for (const logoUrl of ['../.env', 'index.html', 'img/../../package.json', '/img/logos/forbes.png', 'img/logos/forbes.png\u0000']) {
      const res = await client.post('/api/admin/features', { name: 'X', logoUrl });
      expect(res.status, logoUrl).toBe(400);
      expect(res.body.fields.logoUrl).toBeTruthy();
    }
    expect((await client.patch('/api/admin/features/1', { logoUrl: '../package.json' })).status).toBe(400);
    expect(prisma.feature.create).not.toHaveBeenCalled();
    expect(prisma.feature.update).not.toHaveBeenCalled();
  });

  // Review Focus 2
  it('refuses a reorder whose ids do not match the current list, and changes nothing', async () => {
    const { app, prisma, content } = setup();
    const client = await signedIn(app);
    for (const ids of [[1, 2], [1, 1, 2], [1, 2, 3, 4], [1, 2, 9], []]) {
      expect((await client.put('/api/admin/features/order', { ids })).status, JSON.stringify(ids)).toBe(400);
    }
    expect(prisma.feature.update).not.toHaveBeenCalled();
    expect(content.invalidate).not.toHaveBeenCalled();
  });

  it('answers 404 for an unknown item', async () => {
    const { app } = setup();
    const client = await signedIn(app);
    expect((await client.patch('/api/admin/features/99', { name: 'X' })).status).toBe(404);
    expect((await client.delete('/api/admin/features/99')).status).toBe(404);
  });
});

describe('/api/admin/images', () => {
  it('lists the image files for the picker, to any signed-in user and to nobody else', async () => {
    const { app } = setup();
    const anonymous = await adminClient(app);
    expect((await anonymous.get('/api/admin/images')).status).toBe(401);
    const client = await signedIn(app, 'admin@example.com');
    const res = await client.get('/api/admin/images');
    expect(res.status).toBe(200);
    expect(res.body.images).toContain('img/logos/forbes.png');
    expect(res.body.images.every((image) => image.startsWith('img/'))).toBe(true);
  });
});

describe('what the page does with the edits', () => {
  const html = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'index.html'), 'utf8');

  // Review Focus 3
  it('shows HTML typed into a name as text, never as markup', async () => {
    const { app } = setup();
    const client = await signedIn(app);
    const evil = '<img src=x onerror=alert(1)>';
    const created = await client.post('/api/admin/features', { name: evil, logoUrl: 'img/logos/forbes.png' });
    expect(created.status).toBe(201);
    expect(created.body.item.name).toBe(evil); // stored as typed

    const content = { load: async () => ({ ...contentFromSeed(), features: [{ name: evil, logoUrl: 'img/logos/forbes.png' }] }) };
    const page = await createPageRenderer({ html, content }).render();
    expect(page).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(page).not.toContain('<img src=x');
  });

  // Review Focus 5
  it('still serves the page, with the built-in logos, after every logo was deleted', async () => {
    const content = { load: vi.fn(async () => ({ ...contentFromSeed(), features: [] })), invalidate: vi.fn() };
    const app = createApp({ config: testConfig(), brevo: null, users: fakeUsers(), content, admin: { auth: fakeAuthStore(), store: {} } });
    const res = await request(app).get('/');
    expect(res.status).toBe(200);
    expect(res.text).toContain('img/logos/forbes.png');
  });
});
