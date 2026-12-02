import express from 'express';
import request from 'supertest';
import { describe, it, expect, vi } from 'vitest';
import { createBlockRouter } from '../src/admin/block-router.js';

// A tiny store of { id, name } rows, so the generic router can be tested without a database.
function fakeStore(rows = [{ id: 1, name: 'A' }, { id: 2, name: 'B' }, { id: 3, name: 'C' }]) {
  const items = rows.map((row) => ({ ...row }));
  return {
    items,
    list: vi.fn(async () => items.map((item) => ({ ...item }))),
    create: vi.fn(async (data) => {
      const item = { id: Math.max(0, ...items.map((i) => i.id)) + 1, ...data };
      items.push(item);
      return item;
    }),
    update: vi.fn(async (id, data) => {
      const item = items.find((i) => i.id === id);
      if (!item) return null;
      Object.assign(item, data);
      return { ...item };
    }),
    remove: vi.fn(async (id) => {
      const index = items.findIndex((i) => i.id === id);
      if (index === -1) return false;
      items.splice(index, 1);
      return true;
    }),
    reorder: vi.fn(async () => {}),
  };
}

// name must be a non-blank string up to 10 characters
function validate(body, { partial }) {
  if (partial && body.name === undefined) return { data: {} };
  if (typeof body.name !== 'string' || !body.name.trim() || body.name.length > 10) {
    return { fields: { name: 'Name must be 1 to 10 characters.' } };
  }
  return { data: { name: body.name.trim() } };
}

function setup({ role = 'ADMIN', store = fakeStore() } = {}) {
  const content = { invalidate: vi.fn() };
  const images = { isValid: () => true };
  const app = express();
  app.use(express.json());
  app.use((req, res, next) => {
    req.user = role ? { id: 1, role } : undefined;
    next();
  });
  app.use('/things', createBlockRouter({ name: 'things', store, validate, content, images }));
  return { app, store, content };
}

describe('block router: reading', () => {
  it('lists the items, also for the read-only role', async () => {
    const { app } = setup({ role: 'VIEWER' });
    const res = await request(app).get('/things');
    expect(res.status).toBe(200);
    expect(res.body.items.map((i) => i.name)).toEqual(['A', 'B', 'C']);
  });
});

describe('block router: who may write', () => {
  it('refuses every write for VIEWER with 403, and changes nothing', async () => {
    const { app, store, content } = setup({ role: 'VIEWER' });
    expect((await request(app).post('/things').send({ name: 'X' })).status).toBe(403);
    expect((await request(app).patch('/things/1').send({ name: 'X' })).status).toBe(403);
    expect((await request(app).delete('/things/1')).status).toBe(403);
    expect((await request(app).put('/things/order').send({ ids: [3, 2, 1] })).status).toBe(403);
    expect(store.create).not.toHaveBeenCalled();
    expect(store.update).not.toHaveBeenCalled();
    expect(store.remove).not.toHaveBeenCalled();
    expect(store.reorder).not.toHaveBeenCalled();
    expect(content.invalidate).not.toHaveBeenCalled();
  });
});

describe('block router: create, edit, delete', () => {
  it('creates an item (201) and clears the page cache once', async () => {
    const { app, store, content } = setup();
    const res = await request(app).post('/things').send({ name: ' New ', ignored: 'x' });
    expect(res.status).toBe(201);
    expect(res.body.item).toEqual({ id: 4, name: 'New' });
    expect(store.create).toHaveBeenCalledWith({ name: 'New' });
    expect(content.invalidate).toHaveBeenCalledTimes(1);
  });

  it('answers 400 with field messages for a bad body and does not touch the store', async () => {
    const { app, store, content } = setup();
    const res = await request(app).post('/things').send({ name: '   ' });
    expect(res.status).toBe(400);
    expect(res.body.fields.name).toMatch(/1 to 10/);
    expect(store.create).not.toHaveBeenCalled();
    expect(content.invalidate).not.toHaveBeenCalled();
  });

  it('edits only the sent fields', async () => {
    const { app, store, content } = setup();
    const res = await request(app).patch('/things/2').send({ name: 'Bee' });
    expect(res.status).toBe(200);
    expect(res.body.item).toEqual({ id: 2, name: 'Bee' });
    expect(store.update).toHaveBeenCalledWith(2, { name: 'Bee' });
    expect(content.invalidate).toHaveBeenCalledTimes(1);
  });

  it('refuses an edit that has nothing to change', async () => {
    const { app, content } = setup();
    const res = await request(app).patch('/things/2').send({ unknown: 'field' });
    expect(res.status).toBe(400);
    expect(content.invalidate).not.toHaveBeenCalled();
  });

  it('answers 404 for an unknown or malformed id, without clearing the cache', async () => {
    const { app, content } = setup();
    expect((await request(app).patch('/things/99').send({ name: 'X' })).status).toBe(404);
    expect((await request(app).delete('/things/99')).status).toBe(404);
    expect((await request(app).patch('/things/abc').send({ name: 'X' })).status).toBe(404);
    expect((await request(app).delete('/things/1e3')).status).toBe(404);
    expect(content.invalidate).not.toHaveBeenCalled();
  });

  it('deletes an item (204)', async () => {
    const { app, store, content } = setup();
    expect((await request(app).delete('/things/2')).status).toBe(204);
    expect(store.items.map((i) => i.id)).toEqual([1, 3]);
    expect(content.invalidate).toHaveBeenCalledTimes(1);
  });

  it('answers 409 with the store message when the item is still in use, and keeps the cache', async () => {
    const store = fakeStore();
    store.remove.mockRejectedValue(Object.assign(new Error('Used by 2 recipes.'), { code: 'IN_USE' }));
    const { app, content } = setup({ store });
    const res = await request(app).delete('/things/1');
    expect(res.status).toBe(409);
    expect(res.body.error).toBe('Used by 2 recipes.');
    expect(content.invalidate).not.toHaveBeenCalled();
  });

  it('answers 400 with field messages when the store finds a bad reference', async () => {
    const store = fakeStore();
    store.create.mockRejectedValue(Object.assign(new Error('Unknown diet type.'), { code: 'INVALID', fields: { dietTypeIds: 'Unknown diet type.' } }));
    const { app, content } = setup({ store });
    const res = await request(app).post('/things').send({ name: 'X' });
    expect(res.status).toBe(400);
    expect(res.body.fields).toEqual({ dietTypeIds: 'Unknown diet type.' });
    expect(content.invalidate).not.toHaveBeenCalled();
  });

  it('does not hide other store failures: they stay a 500', async () => {
    const store = fakeStore();
    store.create.mockRejectedValue(new Error('connection lost'));
    const { app } = setup({ store });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await request(app).post('/things').send({ name: 'X' });
    expect(res.status).toBe(500);
  });
});

describe('block router: reordering', () => {
  it('saves a valid new order and clears the cache once', async () => {
    const { app, store, content } = setup();
    const res = await request(app).put('/things/order').send({ ids: [3, 1, 2] });
    expect(res.status).toBe(204);
    expect(store.reorder).toHaveBeenCalledWith([3, 1, 2]);
    expect(content.invalidate).toHaveBeenCalledTimes(1);
  });

  it('answers 400, not 500, when an item vanishes between the check and the save', async () => {
    const { app, store, content } = setup();
    store.reorder.mockRejectedValueOnce(Object.assign(new Error('gone'), { code: 'P2025' }));
    const res = await request(app).put('/things/order').send({ ids: [3, 1, 2] });
    expect(res.status).toBe(400);
    expect(content.invalidate).not.toHaveBeenCalled();
  });

  // Review Focus 2: ids that do not match the current list must change nothing.
  it('answers 400 and changes nothing for missing, duplicate, foreign or malformed ids', async () => {
    const { app, store, content } = setup();
    const bad = [
      { ids: [1, 2] }, // one missing
      { ids: [1, 1, 2] }, // duplicate, right length
      { ids: [1, 2, 3, 3] }, // duplicate, too long
      { ids: [1, 2, 4] }, // 4 was never there (or was deleted by someone else)
      { ids: [] },
      { ids: 'abc' },
      { ids: ['1', '2', '3'] },
      { ids: [1.5, 2, 3] },
      {},
    ];
    for (const body of bad) {
      const res = await request(app).put('/things/order').send(body);
      expect(res.status, JSON.stringify(body)).toBe(400);
    }
    expect(store.reorder).not.toHaveBeenCalled();
    expect(content.invalidate).not.toHaveBeenCalled();
  });
});
