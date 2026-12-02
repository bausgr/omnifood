import { describe, expect, it } from 'vitest';
import { assertNotProduction, seedDatabase } from '../prisma/seed-lib.js';
import { dietTypes, galleryImages, users } from '../prisma/seed-data.js';

type Call = { model: string; method: string; args: unknown };

// A prisma stand-in that records every `tx.<model>.<method>(args)` call.
function fakePrisma() {
  const calls: Call[] = [];
  const tx = new Proxy(
    {},
    {
      get: (_target, model: string) =>
        new Proxy(
          {},
          {
            get: (_t, method: string) => async (args: unknown) => {
              calls.push({ model, method, args });
              return undefined;
            },
          },
        ),
    },
  );
  const prisma = { $transaction: async (fn: (client: unknown) => Promise<void>) => fn(tx) };
  return { prisma, calls };
}

const where = (calls: Call[], model: string, method: string) =>
  calls.filter((call) => call.model === model && call.method === method);

describe('assertNotProduction', () => {
  it('throws when NODE_ENV is production', () => {
    expect(() => assertNotProduction({ NODE_ENV: 'production' })).toThrow(/production/i);
  });

  it('allows development and an unset NODE_ENV', () => {
    expect(() => assertNotProduction({ NODE_ENV: 'development' })).not.toThrow();
    expect(() => assertNotProduction({})).not.toThrow();
  });
});

describe('seedDatabase', () => {
  it('never deletes users, so collected sign-ups survive a re-seed', async () => {
    const { prisma, calls } = fakePrisma();
    await seedDatabase(prisma as never);
    const userCalls = calls.filter((call) => call.model === 'user').map((call) => call.method);
    expect(userCalls.every((method) => method === 'upsert')).toBe(true);
  });

  it('upserts every seed user by email without touching passwords or sign-up data', async () => {
    const { prisma, calls } = fakePrisma();
    await seedDatabase(prisma as never);
    const upserts = where(calls, 'user', 'upsert').map((call) => call.args as { where: { email: string }; update: Record<string, unknown> });
    expect(upserts.map((upsert) => upsert.where.email)).toEqual(users.map((user) => user.email));
    for (const upsert of upserts) {
      expect(Object.keys(upsert.update).sort()).toEqual(['avatarUrl', 'name', 'role']);
    }
  });

  it('clears and refills the content tables, children before parents', async () => {
    const { prisma, calls } = fakePrisma();
    await seedDatabase(prisma as never);
    const deleted = where(calls, 'recipeDietType', 'deleteMany').length + where(calls, 'recipe', 'deleteMany').length;
    expect(deleted).toBe(2);
    const order = calls.map((call) => `${call.model}.${call.method}`);
    expect(order.indexOf('recipeDietType.deleteMany')).toBeLessThan(order.indexOf('recipe.deleteMany'));
    expect(order.indexOf('recipe.deleteMany')).toBeLessThan(order.indexOf('dietType.deleteMany'));
    expect(order.indexOf('testimonial.deleteMany')).toBeLessThan(order.indexOf('user.upsert'));
  });

  it('inserts every content row once', async () => {
    const { prisma, calls } = fakePrisma();
    await seedDatabase(prisma as never);
    const created = (model: string) =>
      where(calls, model, 'createMany').reduce((sum, call) => sum + (call.args as { data: unknown[] }).data.length, 0) +
      where(calls, model, 'create').length;
    expect(created('dietType')).toBe(dietTypes.length);
    expect(created('testimonialImage')).toBe(galleryImages.length);
    expect(created('recipe')).toBe(2);
    expect(created('testimonial')).toBe(4);
    expect(created('feature')).toBe(5);
    expect(created('howItWorksStep')).toBe(3);
    expect(created('pricing')).toBe(2);
    expect(created('pricingFeature')).toBe(4);
  });
});
