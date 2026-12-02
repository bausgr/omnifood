import { describe, it, expect, vi } from 'vitest';
import { createTestimonialStore } from '../src/admin/testimonial-store.js';
import { adminApp, adminClient } from './admin-helpers.js';

const VALID = {
  description: ' Best meals I ever had. ',
  isShown: true,
  customerName: ' Dave Bryson ',
  avatarUrl: 'img/customers/dave.jpg',
};

// In-memory testimonial store with the same contract as createTestimonialStore.
function fakeTestimonialStore() {
  const items = [
    { id: 1, description: 'Great', isShown: true, customerName: 'Dave Bryson', avatarUrl: 'img/customers/dave.jpg', sortOrder: 1 },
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
  it('creates a testimonial with the customer name and photo', async () => {
    const { client, testimonials, content } = await setup();
    const res = await client.post('/api/admin/testimonials', VALID);
    expect(res.status).toBe(201);
    expect(testimonials.create).toHaveBeenCalledWith({
      description: 'Best meals I ever had.',
      isShown: true,
      customerName: 'Dave Bryson',
      avatarUrl: 'img/customers/dave.jpg',
    });
    expect(content.invalidate).toHaveBeenCalledTimes(1);
  });

  it('shows a new testimonial by default and lets the photo be left out', async () => {
    const { client, testimonials } = await setup();
    const res = await client.post('/api/admin/testimonials', { description: 'Nice', customerName: 'Bo', avatarUrl: '' });
    expect(res.status).toBe(201);
    expect(testimonials.create).toHaveBeenCalledWith({ description: 'Nice', isShown: true, customerName: 'Bo', avatarUrl: null });
  });

  it.each([
    ['description', ''],
    ['description', 'a'.repeat(601)],
    ['isShown', 'yes'],
    ['isShown', 1],
    ['customerName', '   '],
    ['customerName', 'a'.repeat(81)],
    ['avatarUrl', 'img/customers/missing.jpg'],
    ['avatarUrl', '../package.json'],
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
});

// ---- the store: what it may and may not do to the customer's users row ----

function fakeTestimonialPrisma({ otherTestimonials = 0, exists = true } = {}) {
  const customer = { name: 'Dave Bryson', avatarUrl: 'img/customers/dave.jpg' };
  const row = (extra = {}) => ({ id: 7, customerId: 21, description: 'Great', isShown: true, sortOrder: 2, customer, ...extra });
  const prisma = {
    testimonial: {
      findMany: vi.fn(async () => [row(), row({ id: 8, isShown: false })]),
      findUnique: vi.fn(async () => (exists ? row() : null)),
      aggregate: vi.fn(async () => ({ _max: { sortOrder: 2 } })),
      create: vi.fn(async ({ data }) => row({ ...data, id: 9, customer })),
      update: vi.fn(async ({ data }) => row(data)),
      delete: vi.fn(async () => ({})),
      count: vi.fn(async () => otherTestimonials),
    },
    user: {
      create: vi.fn(async ({ data }) => ({ id: 30, ...data })),
      updateMany: vi.fn(async () => ({ count: 1 })),
      deleteMany: vi.fn(async () => ({ count: 1 })),
    },
  };
  prisma.$transaction = vi.fn(async (work) => (typeof work === 'function' ? work(prisma) : Promise.all(work)));
  return prisma;
}

describe('createTestimonialStore', () => {
  it('lists every testimonial, hidden ones too, with the customer name and photo', async () => {
    const prisma = fakeTestimonialPrisma();
    const items = await createTestimonialStore(prisma).list();
    expect(items.map((item) => item.isShown)).toEqual([true, false]);
    expect(items[0]).toEqual({ id: 7, description: 'Great', isShown: true, customerName: 'Dave Bryson', avatarUrl: 'img/customers/dave.jpg', sortOrder: 2 });
    expect(prisma.testimonial.findMany.mock.calls[0][0].where).toBeUndefined();
  });

  it('creates a customer row that cannot be mistaken for a real sign-up, then the testimonial, last in the list', async () => {
    const prisma = fakeTestimonialPrisma();
    await createTestimonialStore(prisma).create({ description: 'Nice', isShown: true, customerName: 'Bo', avatarUrl: null });
    const user = prisma.user.create.mock.calls[0][0].data;
    expect(Object.keys(user).sort()).toEqual(['avatarUrl', 'email', 'name']);
    expect(user.email).toMatch(/^testimonial-[0-9a-f]{16,}@example\.invalid$/);
    expect(prisma.testimonial.create.mock.calls[0][0].data).toEqual({ customerId: 30, description: 'Nice', isShown: true, sortOrder: 3 });
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
  });

  it('changes only the name and photo of the customer, and only for a CUSTOMER row', async () => {
    const prisma = fakeTestimonialPrisma();
    await createTestimonialStore(prisma).update(7, { description: 'New', customerName: 'Dave B.', avatarUrl: null });
    const call = prisma.user.updateMany.mock.calls[0][0];
    expect(call.where).toEqual({ id: 21, role: 'CUSTOMER' });
    expect(Object.keys(call.data).sort()).toEqual(['avatarUrl', 'name']);
    expect(call.data).toEqual({ name: 'Dave B.', avatarUrl: null });
    expect(prisma.testimonial.update.mock.calls[0][0].data).toEqual({ description: 'New' });
  });

  it('refuses, instead of saying Saved, when the customer is a staff account it must not rename', async () => {
    const prisma = fakeTestimonialPrisma();
    prisma.user.updateMany.mockResolvedValueOnce({ count: 0 });
    await expect(createTestimonialStore(prisma).update(7, { customerName: 'Boss' })).rejects.toMatchObject({ code: 'INVALID', fields: { customerName: expect.any(String) } });
  });

  it('leaves the customer alone when only the text changes', async () => {
    const prisma = fakeTestimonialPrisma();
    await createTestimonialStore(prisma).update(7, { isShown: false });
    expect(prisma.user.updateMany).not.toHaveBeenCalled();
    expect(prisma.testimonial.update.mock.calls[0][0].data).toEqual({ isShown: false });
  });

  it('answers null when editing a testimonial that does not exist', async () => {
    const prisma = fakeTestimonialPrisma({ exists: false });
    expect(await createTestimonialStore(prisma).update(7, { description: 'x' })).toBeNull();
    expect(prisma.user.updateMany).not.toHaveBeenCalled();
  });

  it('deletes the customer row too, but only a testimonial-only one that nobody else uses', async () => {
    const prisma = fakeTestimonialPrisma({ otherTestimonials: 0 });
    expect(await createTestimonialStore(prisma).remove(7)).toBe(true);
    const where = prisma.user.deleteMany.mock.calls[0][0].where;
    expect(where).toEqual({
      id: 21,
      email: { endsWith: '@example.invalid' },
      passwordHash: null,
      heardFrom: null,
      confirmedAt: null,
    });
  });

  it('keeps the customer row when another testimonial still uses it', async () => {
    const prisma = fakeTestimonialPrisma({ otherTestimonials: 1 });
    await createTestimonialStore(prisma).remove(7);
    expect(prisma.testimonial.delete).toHaveBeenCalled();
    expect(prisma.user.deleteMany).not.toHaveBeenCalled();
  });

  it('answers false when deleting a testimonial that does not exist', async () => {
    const prisma = fakeTestimonialPrisma({ exists: false });
    expect(await createTestimonialStore(prisma).remove(7)).toBe(false);
    expect(prisma.testimonial.delete).not.toHaveBeenCalled();
  });
});
