import { describe, it, expect, vi } from 'vitest';
import { createTestimonialStore } from '../src/admin/testimonial-store.js';
import { adminApp, adminClient } from './admin-helpers.js';

const VALID = { description: ' Best meals I ever had. ', isShown: true, customerId: 21 };

// In-memory testimonial store with the same contract as createTestimonialStore.
function fakeTestimonialStore() {
  const items = [
    { id: 1, description: 'Great', isShown: true, customerId: 21, customerName: 'Dave Bryson', avatarUrl: 'img/customers/dave.jpg', sortOrder: 1 },
  ];
  return {
    items,
    list: vi.fn(async () => items.map((item) => ({ ...item }))),
    create: vi.fn(async (data) => {
      const item = { id: items.length + 1, sortOrder: items.length + 1, ...data };
      items.push(item);
      return { ...item };
    }),
    update: vi.fn(async (id, data) => {
      const item = items.find((entry) => entry.id === id);
      if (!item) return null;
      Object.assign(item, data);
      return { ...item };
    }),
    remove: vi.fn(async () => true),
    reorder: vi.fn(async () => {}),
  };
}

async function setup(email = 'admin@example.com') {
  const testimonials = fakeTestimonialStore();
  const { app, content } = adminApp({ store: { testimonials } });
  const client = await adminClient(app);
  await client.login(email);
  return { client, testimonials, content };
}

describe('/api/admin/testimonials', () => {
  it('creates a testimonial for a chosen customer', async () => {
    const { client, testimonials, content } = await setup();
    const res = await client.post('/api/admin/testimonials', VALID);
    expect(res.status).toBe(201);
    expect(testimonials.create).toHaveBeenCalledWith({ description: 'Best meals I ever had.', isShown: true, customerId: 21 });
    expect(content.invalidate).toHaveBeenCalledTimes(1);
  });

  it('shows a new testimonial by default and accepts the id as text', async () => {
    const { client, testimonials } = await setup();
    const res = await client.post('/api/admin/testimonials', { description: 'Nice', customerId: '5' });
    expect(res.status).toBe(201);
    expect(testimonials.create).toHaveBeenCalledWith({ description: 'Nice', isShown: true, customerId: 5 });
  });

  it('ignores a name or photo sent along: those belong to the customer', async () => {
    const { client, testimonials } = await setup();
    await client.post('/api/admin/testimonials', { ...VALID, customerName: 'Hacker', avatarUrl: 'img/hero.png' });
    expect(Object.keys(testimonials.create.mock.calls[0][0]).sort()).toEqual(['customerId', 'description', 'isShown']);
  });

  it.each([
    ['description', ''],
    ['description', 'a'.repeat(601)],
    ['isShown', 'yes'],
    ['isShown', 1],
    ['customerId', ''],
    ['customerId', undefined],
    ['customerId', 0],
    ['customerId', -3],
    ['customerId', 'abc'],
    ['customerId', 2.5],
  ])('refuses %s = %j with a message on that field', async (field, value) => {
    const { client, testimonials, content } = await setup();
    const res = await client.post('/api/admin/testimonials', { ...VALID, [field]: value });
    expect(res.status).toBe(400);
    expect(res.body.fields[field]).toBeTruthy();
    expect(testimonials.create).not.toHaveBeenCalled();
    expect(content.invalidate).not.toHaveBeenCalled();
  });

  it('hides a testimonial by editing only its shown flag', async () => {
    const { client, testimonials } = await setup();
    const res = await client.patch('/api/admin/testimonials/1', { isShown: false });
    expect(res.status).toBe(200);
    expect(testimonials.update).toHaveBeenCalledWith(1, { isShown: false });
  });

  it('answers 400 on the customer field when the store says it is not a customer', async () => {
    const { client, testimonials } = await setup();
    testimonials.create.mockRejectedValueOnce(Object.assign(new Error('x'), { code: 'INVALID', fields: { customerId: 'Choose one of the customers.' } }));
    const res = await client.post('/api/admin/testimonials', VALID);
    expect(res.status).toBe(400);
    expect(res.body.fields.customerId).toBeTruthy();
  });
});

// ---- the store: a testimonial only points at a customer, it never changes a user ----

function fakeTestimonialPrisma({ exists = true, customerRole = 'CUSTOMER' } = {}) {
  const customer = { name: 'Dave Bryson', avatarUrl: 'img/customers/dave.jpg' };
  const row = (extra = {}) => ({ id: 7, customerId: 21, description: 'Great', isShown: true, sortOrder: 2, customer, ...extra });
  const prisma = {
    testimonial: {
      findMany: vi.fn(async () => [row(), row({ id: 8, isShown: false })]),
      findUnique: vi.fn(async () => (exists ? row() : null)),
      aggregate: vi.fn(async () => ({ _max: { sortOrder: 2 } })),
      create: vi.fn(async ({ data }) => row({ ...data, id: 9 })),
      update: vi.fn(async ({ data }) => row(data)),
      delete: vi.fn(async () => ({})),
    },
    user: {
      findFirst: vi.fn(async ({ where }) => (where.role === customerRole ? { id: where.id } : null)),
      create: vi.fn(),
      updateMany: vi.fn(),
      deleteMany: vi.fn(),
    },
  };
  prisma.$transaction = vi.fn(async (work) => (typeof work === 'function' ? work(prisma) : Promise.all(work)));
  return prisma;
}

describe('createTestimonialStore', () => {
  it('lists every testimonial, hidden ones too, with the customer id, name and photo', async () => {
    const prisma = fakeTestimonialPrisma();
    const items = await createTestimonialStore(prisma).list();
    expect(items.map((item) => item.isShown)).toEqual([true, false]);
    expect(items[0]).toEqual({ id: 7, description: 'Great', isShown: true, customerId: 21, customerName: 'Dave Bryson', avatarUrl: 'img/customers/dave.jpg', sortOrder: 2 });
    expect(prisma.testimonial.findMany.mock.calls[0][0].where).toBeUndefined();
  });

  it('creates the testimonial last in the list for an existing customer, and creates no user', async () => {
    const prisma = fakeTestimonialPrisma();
    const item = await createTestimonialStore(prisma).create({ description: 'Nice', isShown: true, customerId: 21 });
    expect(prisma.user.findFirst.mock.calls[0][0].where).toEqual({ id: 21, role: 'CUSTOMER' });
    expect(prisma.testimonial.create.mock.calls[0][0].data).toEqual({ customerId: 21, description: 'Nice', isShown: true, sortOrder: 3 });
    expect(item.customerName).toBe('Dave Bryson');
    expect(prisma.user.create).not.toHaveBeenCalled();
  });

  it('refuses a user that is not a customer (a staff account, or no such user), writing nothing', async () => {
    const prisma = fakeTestimonialPrisma({ customerRole: 'NONE' });
    const store = createTestimonialStore(prisma);
    await expect(store.create({ description: 'x', isShown: true, customerId: 1 })).rejects.toMatchObject({ code: 'INVALID', fields: { customerId: expect.any(String) } });
    await expect(store.update(7, { customerId: 1 })).rejects.toMatchObject({ code: 'INVALID' });
    expect(prisma.testimonial.create).not.toHaveBeenCalled();
    expect(prisma.testimonial.update).not.toHaveBeenCalled();
  });

  it('switches the customer or edits the text without touching any user row', async () => {
    const prisma = fakeTestimonialPrisma();
    const store = createTestimonialStore(prisma);
    await store.update(7, { description: 'New', customerId: 22 });
    expect(prisma.testimonial.update.mock.calls[0][0].data).toEqual({ description: 'New', customerId: 22 });
    await store.update(7, { isShown: false });
    expect(prisma.user.findFirst).toHaveBeenCalledTimes(1); // only checked when the customer changes
    for (const call of ['create', 'updateMany', 'deleteMany']) expect(prisma.user[call]).not.toHaveBeenCalled();
  });

  it('answers null when editing a testimonial that does not exist', async () => {
    const prisma = fakeTestimonialPrisma({ exists: false });
    expect(await createTestimonialStore(prisma).update(7, { description: 'x' })).toBeNull();
  });

  it('deletes only the testimonial, never the customer', async () => {
    const prisma = fakeTestimonialPrisma();
    expect(await createTestimonialStore(prisma).remove(7)).toBe(true);
    expect(prisma.testimonial.delete).toHaveBeenCalledWith({ where: { id: 7 } });
    expect(prisma.user.deleteMany).not.toHaveBeenCalled();
  });

  it('answers false when deleting a testimonial that does not exist', async () => {
    const prisma = fakeTestimonialPrisma({ exists: false });
    expect(await createTestimonialStore(prisma).remove(7)).toBe(false);
    expect(prisma.testimonial.delete).not.toHaveBeenCalled();
  });
});
