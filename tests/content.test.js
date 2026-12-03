import { describe, it, expect, vi } from 'vitest';
import { createContentSource } from '../src/lib/content.js';

const MODELS = [
  'feature',
  'howItWorksStep',
  'dietType',
  'recipe',
  'testimonial',
  'testimonialImage',
  'pricing',
  'pricingFeature',
];

function fakePrisma(overrides = {}) {
  const rows = {
    feature: [{ name: 'Forbes', logoUrl: 'img/logos/forbes.png' }],
    howItWorksStep: [{ title: 'Step', description: 'Desc', imageUrl: 'img/app/app-screen-1.png' }],
    dietType: [{ title: 'Vegan' }, { title: 'Paleo' }],
    recipe: [
      {
        title: 'Avocado Salad',
        imageUrl: 'img/meals/meal-2.jpg',
        calories: 400,
        nutriscore: 92,
        rating: { toString: () => '4.8' },
        ratingCount: 441,
        dietTypes: [
          { dietType: { title: 'Paleo', sortOrder: 7 } },
          { dietType: { title: 'Vegan', sortOrder: 2 } },
        ],
      },
    ],
    testimonial: [
      { description: 'Great', customer: { name: 'Ana Lopez', avatarUrl: 'img/customers/dave.jpg' } },
      { description: 'No photo', customer: { name: 'Bo', avatarUrl: null } },
    ],
    testimonialImage: [{ imageUrl: 'img/gallery/gallery-1.jpg' }],
    pricing: [
      { title: 'Starter', price: { toString: () => '399' }, subtitle: 'per month', attributes: ['1 meal per day', ''] },
      { title: 'Odd', price: { toString: () => '5' }, subtitle: null, attributes: { not: 'an array' } },
    ],
    pricingFeature: [{ title: 'No waste', description: 'Containers' }],
    ...overrides,
  };
  const prisma = {};
  for (const model of MODELS) prisma[model] = { findMany: vi.fn(async () => rows[model]) };
  return prisma;
}

const callCount = (prisma) => MODELS.map((model) => prisma[model].findMany.mock.calls.length);

describe('createContentSource', () => {
  it('maps database rows to the page content shape', async () => {
    const content = await createContentSource(fakePrisma()).load();
    expect(content.features).toEqual([{ name: 'Forbes', logoUrl: 'img/logos/forbes.png' }]);
    expect(content.steps).toEqual([{ title: 'Step', description: 'Desc', imageUrl: 'img/app/app-screen-1.png' }]);
    expect(content.diets).toEqual([{ title: 'Vegan' }, { title: 'Paleo' }]);
    expect(content.recipes[0]).toEqual({
      title: 'Avocado Salad',
      imageUrl: 'img/meals/meal-2.jpg',
      calories: 400,
      nutriscore: 92,
      rating: '4.8',
      ratingCount: 441,
      dietTitles: ['Vegan', 'Paleo'],
    });
    expect(content.testimonials).toEqual([
      { description: 'Great', customerName: 'Ana Lopez', avatarUrl: 'img/customers/dave.jpg' },
      { description: 'No photo', customerName: 'Bo', avatarUrl: null },
    ]);
    expect(content.gallery).toEqual([{ imageUrl: 'img/gallery/gallery-1.jpg' }]);
    expect(content.plans[0]).toEqual({ title: 'Starter', price: '399', subtitle: 'per month', attributes: ['1 meal per day', ''] });
    expect(content.plans[1].attributes).toEqual([]);
    expect(content.planFeatures).toEqual([{ title: 'No waste', description: 'Containers' }]);
  });

  it('orders everything by sortOrder and only asks for shown testimonials', async () => {
    const prisma = fakePrisma();
    await createContentSource(prisma).load();
    for (const model of MODELS) {
      expect(prisma[model].findMany.mock.calls[0][0].orderBy).toEqual({ sortOrder: 'asc' });
    }
    expect(prisma.testimonial.findMany.mock.calls[0][0].where).toEqual({ isShown: true });
  });

  it('serves a second load within the ttl without new queries, and queries again after it', async () => {
    let clock = 1_000;
    const prisma = fakePrisma();
    const source = createContentSource(prisma, { ttlMs: 60_000, now: () => clock });
    await source.load();
    clock += 59_000;
    await source.load();
    expect(callCount(prisma)).toEqual(MODELS.map(() => 1));
    clock += 2_000;
    await source.load();
    expect(callCount(prisma)).toEqual(MODELS.map(() => 2));
  });

  it('shares one database load between simultaneous requests', async () => {
    const prisma = fakePrisma();
    const source = createContentSource(prisma);
    await Promise.all([1, 2, 3, 4, 5].map(() => source.load()));
    expect(callCount(prisma)).toEqual(MODELS.map(() => 1));
  });

  it('returns the stale content when a reload fails', async () => {
    let clock = 0;
    const prisma = fakePrisma();
    const source = createContentSource(prisma, { ttlMs: 1_000, now: () => clock });
    const first = await source.load();
    clock += 5_000;
    prisma.recipe.findMany.mockRejectedValue(new Error('db down'));
    expect(await source.load()).toEqual(first);
  });

  it('does not hammer a failing database: after a failed reload it waits one ttl before retrying', async () => {
    const prisma = fakePrisma();
    let clock = 1_000;
    const source = createContentSource(prisma, { ttlMs: 60_000, now: () => clock });
    await source.load();
    prisma.recipe.findMany.mockRejectedValue(new Error('db down'));
    clock += 61_000;
    await source.load();
    const attempts = prisma.recipe.findMany.mock.calls.length;
    clock += 5_000;
    await source.load();
    expect(prisma.recipe.findMany.mock.calls.length).toBe(attempts);
    clock += 61_000;
    await source.load();
    expect(prisma.recipe.findMany.mock.calls.length).toBe(attempts + 1);
  });

  it('invalidate() makes the next load see a change at once, without waiting for the ttl', async () => {
    const prisma = fakePrisma();
    const source = createContentSource(prisma, { ttlMs: 60_000, now: () => 1_000 });
    await source.load();
    prisma.feature.findMany.mockResolvedValue([{ name: 'New logo', logoUrl: 'img/logos/new.png' }]);
    expect((await source.load()).features[0].name).toBe('Forbes');
    source.invalidate();
    expect((await source.load()).features[0].name).toBe('New logo');
  });

  it('a load that was already running when invalidate() was called does not keep the old data', async () => {
    const prisma = fakePrisma();
    const source = createContentSource(prisma, { ttlMs: 60_000, now: () => 1_000 });
    const running = source.load();
    source.invalidate();
    prisma.feature.findMany.mockResolvedValue([{ name: 'After write', logoUrl: 'img/logos/new.png' }]);
    await running;
    expect((await source.load()).features[0].name).toBe('After write');
  });

  it('still serves the stale copy when the reload after invalidate() fails', async () => {
    const prisma = fakePrisma();
    const source = createContentSource(prisma, { ttlMs: 60_000, now: () => 1_000 });
    const first = await source.load();
    source.invalidate();
    prisma.recipe.findMany.mockRejectedValue(new Error('db down'));
    expect(await source.load()).toEqual(first);
  });

  it('rejects when the first load fails, and tries again after one ttl', async () => {
    let clock = 1_000;
    const prisma = fakePrisma();
    prisma.feature.findMany.mockRejectedValueOnce(new Error('db down'));
    const source = createContentSource(prisma, { ttlMs: 60_000, now: () => clock });
    await expect(source.load()).rejects.toThrow('db down');
    clock += 61_000;
    const content = await source.load();
    expect(content.features).toHaveLength(1);
  });

  it('does not query again within one ttl after a failed first load', async () => {
    let clock = 1_000;
    const prisma = fakePrisma();
    prisma.feature.findMany.mockRejectedValue(new Error('db down'));
    const source = createContentSource(prisma, { ttlMs: 60_000, now: () => clock });
    await expect(source.load()).rejects.toThrow('db down');
    const attempts = prisma.feature.findMany.mock.calls.length;
    clock += 5_000;
    await expect(source.load()).rejects.toThrow('db down');
    await expect(source.load()).rejects.toThrow('db down');
    expect(prisma.feature.findMany.mock.calls.length).toBe(attempts);
    clock += 61_000;
    await expect(source.load()).rejects.toThrow('db down');
    expect(prisma.feature.findMany.mock.calls.length).toBe(attempts + 1);
  });

  it('invalidate() lets the next load retry at once after a failed first load', async () => {
    const prisma = fakePrisma();
    prisma.feature.findMany.mockRejectedValueOnce(new Error('db down'));
    const source = createContentSource(prisma, { ttlMs: 60_000, now: () => 1_000 });
    await expect(source.load()).rejects.toThrow('db down');
    source.invalidate();
    expect((await source.load()).features).toHaveLength(1);
  });

  it('stops serving stale content once it is older than maxStaleMs, so the page uses its backup', async () => {
    let clock = 0;
    const prisma = fakePrisma();
    const source = createContentSource(prisma, { ttlMs: 60_000, maxStaleMs: 900_000, now: () => clock });
    const first = await source.load();
    prisma.recipe.findMany.mockRejectedValue(new Error('db down'));
    clock += 600_000;
    expect(await source.load()).toEqual(first);
    clock += 400_000; // 1,000 s after the last good load
    await expect(source.load()).rejects.toThrow('db down');
  });

  it('recovers after a too-old stale copy was dropped, once the database is back', async () => {
    let clock = 0;
    const prisma = fakePrisma();
    const source = createContentSource(prisma, { ttlMs: 60_000, maxStaleMs: 900_000, now: () => clock });
    await source.load();
    prisma.recipe.findMany.mockRejectedValueOnce(new Error('db down'));
    clock += 1_000_000;
    await expect(source.load()).rejects.toThrow('db down');
    clock += 61_000;
    expect((await source.load()).recipes).toHaveLength(1);
  });

  it('skips a testimonial whose customer is missing instead of failing the whole load', async () => {
    const prisma = fakePrisma({
      testimonial: [
        { description: 'Orphan', customer: null },
        { description: 'Fine', customer: { name: 'Ana', avatarUrl: null } },
      ],
    });
    const content = await createContentSource(prisma).load();
    expect(content.testimonials).toEqual([{ description: 'Fine', customerName: 'Ana', avatarUrl: null }]);
    expect(content.features).toHaveLength(1);
  });
});
