// The four blocks that are plain lists: how-it-works steps, diet types, gallery photos, plan features.
import { describe, it, expect } from 'vitest';
import { createAdminStore } from '../src/admin/store.js';
import { adminApp, adminClient, fakePrisma, prismaError } from './admin-helpers.js';

const BLOCKS = [
  {
    path: 'steps',
    model: 'howItWorksStep',
    rows: [{ id: 1, title: 'Tell us what you like', description: 'Say what you eat.', imageUrl: 'img/app/app-screen-1.png', sortOrder: 1 }],
    valid: { title: ' Choose a plan ', description: 'Pick one.', imageUrl: 'img/app/app-screen-2.png' },
    saved: { title: 'Choose a plan', description: 'Pick one.', imageUrl: 'img/app/app-screen-2.png' },
    invalid: [
      [{ title: '  ', description: 'x', imageUrl: 'img/app/app-screen-1.png' }, 'title'],
      [{ title: 'x', description: 'a'.repeat(501), imageUrl: 'img/app/app-screen-1.png' }, 'description'],
      [{ title: 'x', description: 'x', imageUrl: 'img/app/missing.png' }, 'imageUrl'],
      [{ title: 'a'.repeat(81), description: 'x', imageUrl: 'img/app/app-screen-1.png' }, 'title'],
    ],
    edit: { description: 'New text' },
    html: 'title',
  },
  {
    path: 'diets',
    model: 'dietType',
    rows: [{ id: 1, title: 'Vegan', sortOrder: 1 }],
    valid: { title: ' Keto ' },
    saved: { title: 'Keto' },
    invalid: [[{ title: '' }, 'title'], [{ title: 'a'.repeat(41) }, 'title'], [{}, 'title']],
    edit: { title: 'Plant based' },
    html: 'title',
  },
  {
    path: 'gallery',
    model: 'testimonialImage',
    rows: [{ id: 1, imageUrl: 'img/gallery/gallery-1.jpg', sortOrder: 1 }],
    valid: { imageUrl: 'img/gallery/gallery-10.jpg' },
    saved: { imageUrl: 'img/gallery/gallery-10.jpg' },
    invalid: [[{ imageUrl: '' }, 'imageUrl'], [{ imageUrl: '../package.json' }, 'imageUrl'], [{ imageUrl: 'img/gallery/none.jpg' }, 'imageUrl']],
    edit: { imageUrl: 'img/gallery/gallery-11.jpg' },
    html: null,
  },
  {
    path: 'plan-features',
    model: 'pricingFeature',
    rows: [{ id: 1, icon: 'leaf-outline', title: 'No waste', description: 'Recycled containers.', sortOrder: 1 }],
    valid: { icon: 'flame-outline', title: ' Fresh ', description: 'Cooked today.' },
    saved: { icon: 'flame-outline', title: 'Fresh', description: 'Cooked today.' },
    invalid: [
      [{ icon: 'Flame Outline', title: 'x', description: 'x' }, 'icon'],
      [{ icon: 'flame-outline', title: '', description: 'x' }, 'title'],
      [{ icon: 'flame-outline', title: 'x', description: 'a'.repeat(201) }, 'description'],
      [{ icon: '', title: 'x', description: 'x' }, 'icon'],
    ],
    edit: { icon: 'nutrition-outline' },
    html: 'title',
  },
];

async function setup(block) {
  const prisma = fakePrisma({ [block.model]: block.rows });
  const { app, content } = adminApp({ store: createAdminStore(prisma) });
  const client = await adminClient(app);
  await client.login();
  return { prisma, content, client, url: `/api/admin/${block.path}` };
}

describe.each(BLOCKS)('/api/admin/$path', (block) => {
  it('lists, creates, edits, reorders and deletes, clearing the page cache after each write', async () => {
    const { client, url, content } = await setup(block);
    expect((await client.get(url)).body.items).toHaveLength(1);

    const created = await client.post(url, block.valid);
    expect(created.status).toBe(201);
    expect(created.body.item).toMatchObject({ ...block.saved, sortOrder: 2 });

    const edited = await client.patch(`${url}/${created.body.item.id}`, block.edit);
    expect(edited.status).toBe(200);
    expect(edited.body.item).toMatchObject(block.edit);

    expect((await client.put(`${url}/order`, { ids: [created.body.item.id, 1] })).status).toBe(204);
    expect((await client.get(url)).body.items.map((item) => item.id)).toEqual([created.body.item.id, 1]);

    expect((await client.delete(`${url}/${created.body.item.id}`)).status).toBe(204);
    expect(content.invalidate).toHaveBeenCalledTimes(4);
  });

  it.each(block.invalid)('refuses %j with a message on "%s"', async (body, field) => {
    const { client, url, prisma, content } = await setup(block);
    const res = await client.post(url, body);
    expect(res.status).toBe(400);
    expect(res.body.fields[field]).toBeTruthy();
    expect(prisma[block.model].create).not.toHaveBeenCalled();
    expect(content.invalidate).not.toHaveBeenCalled();
  });

  it('keeps the other fields when only one is edited, and refuses a bad edit', async () => {
    const { client, url, prisma } = await setup(block);
    const [badBody, badField] = block.invalid[0];
    const bad = await client.patch(`${url}/1`, { [badField]: badBody[badField] ?? '' });
    expect(bad.status).toBe(400);
    expect(prisma[block.model].update).not.toHaveBeenCalled();
    const good = await client.patch(`${url}/1`, block.edit);
    expect(good.body.item).toMatchObject({ ...block.rows[0], ...block.edit });
  });

  // Review Focus 3: text typed with HTML is stored as typed and escaped where it is shown.
  it.skipIf(!block.html)('stores HTML typed into the text as text', async () => {
    const { client, url } = await setup(block);
    const evil = '<script>alert(1)</script>';
    const res = await client.post(url, { ...block.valid, [block.html]: evil });
    expect(res.status).toBe(201);
    expect(res.body.item[block.html]).toBe(evil);
  });
});

describe('diet types in use', () => {
  it('explains a duplicate title and a diet that recipes still use, with 409', async () => {
    const prisma = fakePrisma({ dietType: [{ id: 1, title: 'Vegan', sortOrder: 1 }] });
    const { app, content } = adminApp({ store: createAdminStore(prisma) });
    const client = await adminClient(app);
    await client.login();

    prisma.dietType.create.mockRejectedValueOnce(prismaError('P2002'));
    const duplicate = await client.post('/api/admin/diets', { title: 'Vegan' });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error).toMatch(/already exists/i);

    prisma.dietType.delete.mockRejectedValueOnce(prismaError('P2003'));
    const used = await client.delete('/api/admin/diets/1');
    expect(used.status).toBe(409);
    expect(used.body.error).toMatch(/recipes/i);
    expect(content.invalidate).not.toHaveBeenCalled();
  });
});
