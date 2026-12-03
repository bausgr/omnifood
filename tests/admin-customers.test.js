import { describe, it, expect, vi } from 'vitest';
import { createCustomerStore } from '../src/admin/customer-store.js';
import { adminApp, adminClient } from './admin-helpers.js';

function fakeCustomerStore() {
  const items = [{ id: 21, name: 'Dave Bryson', email: 'dave@example.com', avatarUrl: 'img/customers/dave.jpg' }];
  return {
    items,
    list: vi.fn(async () => items.map((item) => ({ ...item }))),
    create: vi.fn(async (data) => {
      const item = { id: 30, email: 'customer-x@example.invalid', ...data };
      items.push(item);
      return { ...item };
    }),
    update: vi.fn(async (id, data) => {
      const item = items.find((entry) => entry.id === id);
      if (!item) return null;
      Object.assign(item, data);
      return { ...item };
    }),
  };
}

async function setup() {
  const customers = fakeCustomerStore();
  const { app, content } = adminApp({ store: { customers } });
  const client = await adminClient(app);
  await client.login();
  return { app, client, customers, content };
}

describe('/api/admin/customers', () => {
  it('needs a signed-in administrator', async () => {
    const { app } = await setup();
    const anonymous = await adminClient(app);
    expect((await anonymous.get('/api/admin/customers')).status).toBe(401);
  });

  it('lists the customers with their email, so two people with one name can be told apart', async () => {
    const { client } = await setup();
    const res = await client.get('/api/admin/customers');
    expect(res.status).toBe(200);
    expect(res.body.items).toEqual([{ id: 21, name: 'Dave Bryson', email: 'dave@example.com', avatarUrl: 'img/customers/dave.jpg' }]);
  });

  it('adds a customer with a trimmed name and an uploaded photo, and clears the page cache', async () => {
    const { client, customers, content } = await setup();
    const res = await client.post('/api/admin/customers', { name: ' Bo Peep ', avatarUrl: 'img/customers/ben.jpg' });
    expect(res.status).toBe(201);
    expect(customers.create).toHaveBeenCalledWith({ name: 'Bo Peep', avatarUrl: 'img/customers/ben.jpg' });
    expect(content.invalidate).toHaveBeenCalledTimes(1);
  });

  it('lets the photo be left out', async () => {
    const { client, customers } = await setup();
    await client.post('/api/admin/customers', { name: 'Bo' });
    expect(customers.create).toHaveBeenCalledWith({ name: 'Bo', avatarUrl: null });
  });

  it.each([
    ['name', ''],
    ['name', 'a'.repeat(81)],
    ['avatarUrl', 'img/logos/forbes.png'], // another section's folder
    ['avatarUrl', 'img/customers/missing.jpg'],
    ['avatarUrl', '../package.json'],
  ])('refuses %s = %j', async (field, value) => {
    const { client, customers } = await setup();
    const res = await client.post('/api/admin/customers', { name: 'Bo', [field]: value });
    expect(res.status).toBe(400);
    expect(res.body.fields[field]).toBeTruthy();
    expect(customers.create).not.toHaveBeenCalled();
  });

  it('edits only the name and photo; the email, role and password cannot be sent', async () => {
    const { client, customers } = await setup();
    const res = await client.patch('/api/admin/customers/21', { name: 'Dave B.', email: 'x@y.z', role: 'ADMIN', passwordHash: 'h' });
    expect(res.status).toBe(200);
    expect(customers.update).toHaveBeenCalledWith(21, { name: 'Dave B.' });
  });

  it('has no delete and no reorder route', async () => {
    const { client, customers } = await setup();
    expect((await client.delete('/api/admin/customers/21')).status).toBe(404);
    expect((await client.put('/api/admin/customers/order', { ids: [21] })).status).toBe(404);
    expect(customers.items).toHaveLength(1);
  });

  it('answers 404 for a customer that does not exist', async () => {
    const { client } = await setup();
    expect((await client.patch('/api/admin/customers/999', { name: 'X' })).status).toBe(404);
  });
});

describe('createCustomerStore', () => {
  function fakePrisma(count = 1) {
    return {
      user: {
        findMany: vi.fn(async () => []),
        create: vi.fn(async ({ data }) => ({ id: 40, ...data })),
        updateMany: vi.fn(async () => ({ count })),
        findFirst: vi.fn(async () => ({ id: 21, name: 'N', email: 'e', avatarUrl: null })),
      },
    };
  }

  it('lists only CUSTOMER rows and never selects a password hash', async () => {
    const prisma = fakePrisma();
    await createCustomerStore(prisma).list();
    const query = prisma.user.findMany.mock.calls[0][0];
    expect(query.where).toEqual({ role: 'CUSTOMER' });
    expect(Object.keys(query.select).sort()).toEqual(['avatarUrl', 'email', 'id', 'name']);
  });

  it('creates a CUSTOMER with an address that cannot belong to a real sign-up, and no password', async () => {
    const prisma = fakePrisma();
    await createCustomerStore(prisma).create({ name: 'Bo', avatarUrl: null });
    const data = prisma.user.create.mock.calls[0][0].data;
    expect(data).toMatchObject({ name: 'Bo', avatarUrl: null, role: 'CUSTOMER' });
    expect(data.email).toMatch(/^customer-[0-9a-f]{16}@example\.invalid$/);
    expect(data).not.toHaveProperty('passwordHash');
  });

  it('updates only a CUSTOMER row, and answers null when there is none', async () => {
    const prisma = fakePrisma();
    await createCustomerStore(prisma).update(21, { name: 'New' });
    expect(prisma.user.updateMany.mock.calls[0][0]).toEqual({ where: { id: 21, role: 'CUSTOMER' }, data: { name: 'New' } });
    expect(await createCustomerStore(fakePrisma(0)).update(1, { name: 'x' })).toBeNull();
  });
});
