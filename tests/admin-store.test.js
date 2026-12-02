import { describe, it, expect } from 'vitest';
import { createAdminStore, createOrderedStore } from '../src/admin/store.js';
import { fakePrisma, prismaError } from './admin-helpers.js';

const rows = () => [
  { id: 1, name: 'First', sortOrder: 1 },
  { id: 2, name: 'Second', sortOrder: 2 },
  { id: 3, name: 'Third', sortOrder: 3 },
];

function setup(models = { feature: rows() }) {
  const prisma = fakePrisma(models);
  return { prisma, store: createOrderedStore(prisma, 'feature') };
}

describe('createOrderedStore', () => {
  it('lists the rows in their saved order', async () => {
    const { prisma, store } = setup({ feature: [rows()[2], rows()[0], rows()[1]] });
    expect((await store.list()).map((row) => row.id)).toEqual([1, 2, 3]);
    expect(prisma.feature.findMany.mock.calls[0][0].orderBy).toEqual([{ sortOrder: 'asc' }, { id: 'asc' }]);
  });

  it('appends a new row after the last one, inside a transaction', async () => {
    const { prisma, store } = setup();
    const created = await store.create({ name: 'Fourth' });
    expect(created).toMatchObject({ id: 4, name: 'Fourth', sortOrder: 4 });
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
  });

  it('puts the first row of an empty list at 1', async () => {
    const { store } = setup({ feature: [] });
    expect((await store.create({ name: 'Only' })).sortOrder).toBe(1);
  });

  it('updates only the given fields and returns null for a missing row', async () => {
    const { store } = setup();
    expect(await store.update(2, { name: 'Renamed' })).toMatchObject({ id: 2, name: 'Renamed', sortOrder: 2 });
    expect(await store.update(99, { name: 'x' })).toBeNull();
  });

  it('removes a row, and says false for a missing one', async () => {
    const { store } = setup();
    expect(await store.remove(2)).toBe(true);
    expect((await store.list()).map((row) => row.id)).toEqual([1, 3]);
    expect(await store.remove(2)).toBe(false);
  });

  it('turns a database restriction or duplicate into an IN_USE error with a readable message', async () => {
    const { prisma, store } = setup();
    prisma.feature.delete.mockRejectedValue(prismaError('P2003'));
    await expect(store.remove(1)).rejects.toMatchObject({ code: 'IN_USE', message: expect.stringMatching(/in use/i) });
    prisma.feature.create.mockRejectedValue(prismaError('P2002'));
    await expect(store.create({ name: 'First' })).rejects.toMatchObject({ code: 'IN_USE', message: expect.stringMatching(/already exists/i) });
  });

  it('uses the given message when a row cannot be deleted because it is in use', async () => {
    const prisma = fakePrisma({ feature: rows() });
    const store = createOrderedStore(prisma, 'feature', { inUseMessage: 'Used by recipes.' });
    prisma.feature.delete.mockRejectedValue(prismaError('P2003'));
    await expect(store.remove(1)).rejects.toMatchObject({ code: 'IN_USE', message: 'Used by recipes.' });
  });

  it('does not hide other database errors', async () => {
    const { prisma, store } = setup();
    prisma.feature.delete.mockRejectedValue(prismaError('P1001'));
    await expect(store.remove(1)).rejects.toMatchObject({ code: 'P1001' });
  });

  it('renumbers the rows 1..n in the given order, in one transaction', async () => {
    const { prisma, store } = setup();
    await store.reorder([3, 1, 2]);
    expect((await store.list()).map((row) => [row.id, row.sortOrder])).toEqual([[3, 1], [1, 2], [2, 3]]);
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
  });
});

describe('createAdminStore', () => {
  it('counts the rows of every block under the keys the dashboard uses', async () => {
    const prisma = fakePrisma({
      feature: rows(),
      howItWorksStep: rows().slice(0, 1),
      dietType: [],
      recipe: rows().slice(0, 2),
      testimonial: rows(),
      testimonialImage: rows(),
      pricing: rows().slice(0, 2),
      pricingFeature: rows(),
    });
    expect(await createAdminStore(prisma).counts()).toEqual({
      features: 3,
      steps: 1,
      diets: 0,
      recipes: 2,
      testimonials: 3,
      gallery: 3,
      plans: 2,
      planFeatures: 3,
    });
  });

  it('has an ordered store for features', () => {
    const store = createAdminStore(fakePrisma({ feature: [] }));
    for (const method of ['list', 'create', 'update', 'remove', 'reorder']) expect(typeof store.features[method]).toBe('function');
  });
});
