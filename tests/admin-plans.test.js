import { describe, it, expect } from 'vitest';
import { createAdminStore } from '../src/admin/store.js';
import { createPlanStore } from '../src/admin/plan-store.js';
import { renderBlocks } from '../src/lib/blocks.js';
import { adminApp, adminClient, fakePrisma } from './admin-helpers.js';

const rows = () => [
  { id: 1, title: 'Starter', price: { toString: () => '399' }, subtitle: 'per month', attributes: ['1 meal per day', ''], isBestValue: false, sortOrder: 1 },
];
const VALID = {
  title: ' Family ',
  price: '12.50',
  subtitle: ' per month ',
  attributes: ['**3 meals** per day', 'Delivery is free', ''],
};

async function setup(email = 'admin@example.com') {
  const prisma = fakePrisma({ pricing: rows() });
  const { app, content } = adminApp({ store: createAdminStore(prisma) });
  const client = await adminClient(app);
  await client.login(email);
  return { client, prisma, content };
}

describe('/api/admin/plans', () => {
  it('lists plans with the price as text and without the unused best-value flag', async () => {
    const { client } = await setup();
    const res = await client.get('/api/admin/plans');
    expect(res.body.items[0]).toEqual({ id: 1, title: 'Starter', price: '399', subtitle: 'per month', attributes: ['1 meal per day', ''], sortOrder: 1 });
  });

  it('creates a plan, keeping **bold** markers and a blank spacer line as typed', async () => {
    const { client, prisma, content } = await setup();
    const res = await client.post('/api/admin/plans', VALID);
    expect(res.status).toBe(201);
    expect(prisma.pricing.create.mock.calls[0][0].data).toMatchObject({
      title: 'Family',
      price: '12.50',
      subtitle: 'per month',
      attributes: ['**3 meals** per day', 'Delivery is free', ''],
      sortOrder: 2,
    });
    expect(res.body.item.price).toBe('12.50');
    expect(content.invalidate).toHaveBeenCalledTimes(1);
  });

  it('renders a saved **bold** marker as bold text on the page', () => {
    const html = renderBlocks.plans({ plans: [{ title: 'Family', price: '12.50', subtitle: null, attributes: ['**3 meals** per day', ''] }] });
    expect(html).toContain('<strong>3 meals</strong>');
  });

  it('leaves the subtitle out when it is blank', async () => {
    const { client, prisma } = await setup();
    await client.post('/api/admin/plans', { ...VALID, subtitle: '  ' });
    expect(prisma.pricing.create.mock.calls[0][0].data.subtitle).toBeNull();
  });

  // Review Focus 4
  it.each([
    ['price', '1e3'],
    ['price', '-5'],
    ['price', '9.999'],
    ['price', '10000'],
    ['price', ''],
    ['price', 'abc'],
    ['title', '  '],
    ['title', 'a'.repeat(41)],
    ['subtitle', 'a'.repeat(121)],
    ['attributes', []],
    ['attributes', Array.from({ length: 11 }, () => 'x')],
    ['attributes', ['ok', 5]],
    ['attributes', 'one line'],
    ['attributes', ['a'.repeat(121)]],
  ])('refuses %s = %j with a message on that field, and stores nothing', async (field, value) => {
    const { client, prisma, content } = await setup();
    const res = await client.post('/api/admin/plans', { ...VALID, [field]: value });
    expect(res.status).toBe(400);
    expect(res.body.fields[field]).toBeTruthy();
    expect(prisma.pricing.create).not.toHaveBeenCalled();
    expect(content.invalidate).not.toHaveBeenCalled();
  });

  it('edits one field at a time and refuses a bad price on edit', async () => {
    const { client, prisma } = await setup();
    expect((await client.patch('/api/admin/plans/1', { price: '1e3' })).status).toBe(400);
    expect(prisma.pricing.update).not.toHaveBeenCalled();
    const ok = await client.patch('/api/admin/plans/1', { price: '449' });
    expect(ok.status).toBe(200);
    expect(ok.body.item).toMatchObject({ id: 1, title: 'Starter', price: '449' });
  });
});

describe('createPlanStore', () => {
  it('is an ordered store whose rows show the price as text', async () => {
    const store = createPlanStore(fakePrisma({ pricing: rows() }));
    const [plan] = await store.list();
    expect(plan.price).toBe('399');
    expect(plan).not.toHaveProperty('isBestValue');
    for (const method of ['create', 'update', 'remove', 'reorder']) expect(typeof store[method]).toBe('function');
  });
});
