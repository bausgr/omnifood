import { describe, it, expect, vi } from 'vitest';
import { createRecipeStore } from '../src/admin/recipe-store.js';
import { adminApp, adminClient } from './admin-helpers.js';

const VALID = {
  title: ' Rich Veggie Bowl ',
  imageUrl: 'img/meals/meal-1.jpg',
  calories: '520',
  nutriscore: '88',
  rating: '4.7',
  ratingCount: '120',
  dietTypeIds: [1, 2],
};

// In-memory recipe store with the same contract as createRecipeStore (diets 1 and 2 exist).
function fakeRecipeStore() {
  const items = [
    { id: 1, title: 'Avocado Salad', imageUrl: 'img/meals/meal-2.jpg', calories: 400, nutriscore: 92, rating: '4.8', ratingCount: 441, dietTypeIds: [1], sortOrder: 1 },
  ];
  const known = [1, 2];
  const check = (ids) => {
    if (ids && ids.some((id) => !known.includes(id))) {
      throw Object.assign(new Error('Unknown diet type.'), { code: 'INVALID', fields: { dietTypeIds: 'Choose diet types from the list.' } });
    }
  };
  return {
    items,
    list: vi.fn(async () => items.map((item) => ({ ...item }))),
    create: vi.fn(async (data) => {
      check(data.dietTypeIds);
      const item = { id: items.length + 1, sortOrder: items.length + 1, ...data };
      items.push(item);
      return { ...item };
    }),
    update: vi.fn(async (id, data) => {
      check(data.dietTypeIds);
      const item = items.find((entry) => entry.id === id);
      if (!item) return null;
      Object.assign(item, data);
      return { ...item };
    }),
    remove: vi.fn(async (id) => items.splice(items.findIndex((entry) => entry.id === id), 1).length === 1),
    reorder: vi.fn(async () => {}),
  };
}

async function setup(role = 'admin@example.com') {
  const recipes = fakeRecipeStore();
  const { app, content } = adminApp({ store: { recipes } });
  const client = await adminClient(app);
  await client.login(role);
  return { client, recipes, content };
}

describe('/api/admin/recipes', () => {
  it('creates a recipe with its diet types, turning the form text into numbers', async () => {
    const { client, recipes, content } = await setup();
    const res = await client.post('/api/admin/recipes', VALID);
    expect(res.status).toBe(201);
    expect(recipes.create).toHaveBeenCalledWith({
      title: 'Rich Veggie Bowl',
      imageUrl: 'img/meals/meal-1.jpg',
      calories: 520,
      nutriscore: 88,
      rating: '4.7',
      ratingCount: 120,
      dietTypeIds: [1, 2],
    });
    expect(content.invalidate).toHaveBeenCalledTimes(1);
  });

  it('accepts a recipe without any diet type', async () => {
    const { client } = await setup();
    expect((await client.post('/api/admin/recipes', { ...VALID, dietTypeIds: [] })).status).toBe(201);
  });

  // Review Focus 4
  it.each([
    ['rating', '4.55'],
    ['rating', '5.1'],
    ['rating', '-1'],
    ['rating', 'abc'],
    ['rating', ''],
    ['calories', '-1'],
    ['calories', '12abc'],
    ['calories', '1e3'],
    ['calories', ''],
    ['calories', '5001'],
    ['nutriscore', '101'],
    ['nutriscore', '8.5'],
    ['nutriscore', ''],
    ['ratingCount', '-3'],
    ['ratingCount', 'many'],
    ['title', '   '],
    ['title', 'a'.repeat(81)],
    ['imageUrl', 'img/meals/missing.jpg'],
    ['dietTypeIds', 'vegan'],
    ['dietTypeIds', [1, 'x']],
  ])('refuses %s = %j with a message on that field, and stores nothing', async (field, value) => {
    const { client, recipes, content } = await setup();
    const res = await client.post('/api/admin/recipes', { ...VALID, [field]: value });
    expect(res.status).toBe(400);
    expect(res.body.fields[field]).toBeTruthy();
    expect(recipes.create).not.toHaveBeenCalled();
    expect(content.invalidate).not.toHaveBeenCalled();
  });

  it('answers 400 on the diet field when a chosen diet type does not exist', async () => {
    const { client, content } = await setup();
    const res = await client.post('/api/admin/recipes', { ...VALID, dietTypeIds: [1, 99] });
    expect(res.status).toBe(400);
    expect(res.body.fields.dietTypeIds).toBeTruthy();
    expect(content.invalidate).not.toHaveBeenCalled();
  });

  it('edits only the sent fields: a title change does not touch the diet types', async () => {
    const { client, recipes } = await setup();
    const res = await client.patch('/api/admin/recipes/1', { title: 'Avocado Bowl' });
    expect(res.status).toBe(200);
    expect(recipes.update).toHaveBeenCalledWith(1, { title: 'Avocado Bowl' });
    expect(res.body.item.dietTypeIds).toEqual([1]);
  });
});

// ---- the store, against a recording fake of the Prisma client ----

function fakeRecipePrisma({ knownDiets = [1, 2] } = {}) {
  const row = (extra = {}) => ({
    id: 5,
    title: 'Bowl',
    imageUrl: 'img/meals/meal-1.jpg',
    calories: 500,
    nutriscore: 80,
    rating: { toString: () => '4.5' },
    ratingCount: 10,
    sortOrder: 3,
    dietTypes: [{ dietTypeId: 2 }, { dietTypeId: 1 }],
    ...extra,
  });
  const prisma = {
    recipe: {
      findMany: vi.fn(async () => [row()]),
      aggregate: vi.fn(async () => ({ _max: { sortOrder: 3 } })),
      create: vi.fn(async ({ data }) => row({ ...data, id: 6, dietTypes: data.dietTypes?.create ?? [] })),
      update: vi.fn(async ({ data }) => row({ ...data, dietTypes: undefined })),
      findUnique: vi.fn(async () => row()),
    },
    dietType: { count: vi.fn(async ({ where }) => where.id.in.filter((id) => knownDiets.includes(id)).length) },
    recipeDietType: { deleteMany: vi.fn(async () => ({})), createMany: vi.fn(async () => ({})) },
  };
  prisma.$transaction = vi.fn(async (work) => (typeof work === 'function' ? work(prisma) : Promise.all(work)));
  return prisma;
}

describe('createRecipeStore', () => {
  const data = { title: 'Bowl', imageUrl: 'img/meals/meal-1.jpg', calories: 500, nutriscore: 80, rating: '4.5', ratingCount: 10 };

  it('lists recipes with their diet type ids and the rating as text', async () => {
    const [item] = await createRecipeStore(fakeRecipePrisma()).list();
    expect(item).toMatchObject({ id: 5, title: 'Bowl', rating: '4.5', sortOrder: 3 });
    expect(item.dietTypeIds.sort()).toEqual([1, 2]);
  });

  it('creates the recipe last in the list, linked to its diet types, in one transaction', async () => {
    const prisma = fakeRecipePrisma();
    const created = await createRecipeStore(prisma).create({ ...data, dietTypeIds: [1, 2] });
    const args = prisma.recipe.create.mock.calls[0][0];
    expect(args.data.sortOrder).toBe(4);
    expect(args.data.dietTypes.create).toEqual([{ dietTypeId: 1 }, { dietTypeId: 2 }]);
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(created.id).toBe(6);
  });

  it('refuses a diet type that does not exist, before writing anything', async () => {
    const prisma = fakeRecipePrisma();
    await expect(createRecipeStore(prisma).create({ ...data, dietTypeIds: [1, 99] })).rejects.toMatchObject({
      code: 'INVALID',
      fields: { dietTypeIds: expect.any(String) },
    });
    expect(prisma.recipe.create).not.toHaveBeenCalled();
  });

  it('replaces the diet links only when the edit sends dietTypeIds', async () => {
    const prisma = fakeRecipePrisma();
    const store = createRecipeStore(prisma);
    await store.update(5, { title: 'Renamed' });
    expect(prisma.recipeDietType.deleteMany).not.toHaveBeenCalled();
    await store.update(5, { dietTypeIds: [2] });
    expect(prisma.recipeDietType.deleteMany).toHaveBeenCalledWith({ where: { recipeId: 5 } });
    expect(prisma.recipeDietType.createMany).toHaveBeenCalledWith({ data: [{ recipeId: 5, dietTypeId: 2 }] });
  });

  it('never passes dietTypeIds to the recipe row itself', async () => {
    const prisma = fakeRecipePrisma();
    await createRecipeStore(prisma).update(5, { title: 'x', dietTypeIds: [1] });
    expect(prisma.recipe.update.mock.calls[0][0].data).toEqual({ title: 'x' });
  });

  it('answers null for a recipe that does not exist', async () => {
    const prisma = fakeRecipePrisma();
    prisma.recipe.update.mockRejectedValue(Object.assign(new Error('x'), { code: 'P2025' }));
    expect(await createRecipeStore(prisma).update(77, { title: 'x' })).toBeNull();
  });
});
