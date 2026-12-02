import { describe, it, expect, vi } from 'vitest';
import { createUsersStore } from '../src/lib/users-store.js';

function fakePrisma() {
  return { user: { upsert: vi.fn(async () => ({})), updateMany: vi.fn(async () => ({ count: 1 })) } };
}

describe('createUsersStore', () => {
  it('recordSignup upserts by email and never changes an existing user', async () => {
    const prisma = fakePrisma();
    await createUsersStore(prisma).recordSignup({ name: 'Ana Lopez', email: 'ana@example.com', heardFrom: 'youtube' });
    expect(prisma.user.upsert).toHaveBeenCalledWith({
      where: { email: 'ana@example.com' },
      update: {},
      create: { name: 'Ana Lopez', email: 'ana@example.com', heardFrom: 'youtube' },
    });
  });

  it('recordSignup leaves role and password to the schema defaults', async () => {
    const prisma = fakePrisma();
    await createUsersStore(prisma).recordSignup({ name: 'Ana Lopez', email: 'ana@example.com', heardFrom: 'ad' });
    const { create } = prisma.user.upsert.mock.calls[0][0];
    expect(create).not.toHaveProperty('role');
    expect(create).not.toHaveProperty('passwordHash');
  });

  it('markConfirmed only sets confirmedAt when it is still empty (keeps the first one)', async () => {
    const prisma = fakePrisma();
    const at = new Date(Date.UTC(2026, 11, 2));
    await createUsersStore(prisma).markConfirmed('ana@example.com', at);
    expect(prisma.user.updateMany).toHaveBeenCalledWith({
      where: { email: 'ana@example.com', confirmedAt: null },
      data: { confirmedAt: at },
    });
  });
});
