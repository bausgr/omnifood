import { describe, it, expect, vi } from 'vitest';
import { upsertStaffUser, validatePassword } from '../src/admin/staff-user.js';

function fakePrisma(existing = null) {
  return {
    user: {
      findUnique: vi.fn().mockResolvedValue(existing),
      create: vi.fn(async ({ data }) => ({ id: 7, ...data })),
      update: vi.fn(async ({ data }) => ({ id: existing?.id ?? 7, ...data })),
    },
    refreshToken: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
    $transaction: vi.fn(async (work) => work),
  };
}
const INPUT = { email: ' Admin@Example.com ', name: ' Chris ', role: 'ADMIN', passwordHash: 'hash' };

describe('upsertStaffUser', () => {
  it('creates a new ADMIN with a lower-cased email and trimmed name', async () => {
    const prisma = fakePrisma();
    const result = await upsertStaffUser(prisma, INPUT);
    expect(result.created).toBe(true);
    expect(prisma.user.findUnique).toHaveBeenCalledWith({ where: { email: 'admin@example.com' } });
    expect(prisma.user.create.mock.calls[0][0].data).toEqual({ email: 'admin@example.com', name: 'Chris', role: 'ADMIN', passwordHash: 'hash', isActive: true });
  });

  it.each(['CUSTOMER', 'STAFF', 'VIEWER', 'admin', '', undefined])('refuses the role %j and writes nothing', async (role) => {
    const prisma = fakePrisma();
    await expect(upsertStaffUser(prisma, { ...INPUT, role })).rejects.toThrow(/role/i);
    expect(prisma.user.create).not.toHaveBeenCalled();
  });

  it.each(['', 'not-an-email', 'a@b'])('refuses the email %j', async (email) => {
    await expect(upsertStaffUser(fakePrisma(), { ...INPUT, email })).rejects.toThrow(/email/i);
  });

  it('refuses a blank name', async () => {
    await expect(upsertStaffUser(fakePrisma(), { ...INPUT, name: '  ' })).rejects.toThrow(/name/i);
  });

  it('updates an existing staff user (password, role, active) and signs them out everywhere', async () => {
    const prisma = fakePrisma({ id: 3, role: 'VIEWER', email: 'admin@example.com' });
    const result = await upsertStaffUser(prisma, INPUT);
    expect(result.created).toBe(false);
    expect(prisma.user.update.mock.calls[0][0]).toEqual({
      where: { id: 3 },
      data: { name: 'Chris', role: 'ADMIN', passwordHash: 'hash', isActive: true },
    });
    expect(prisma.refreshToken.updateMany.mock.calls[0][0].where).toEqual({ userId: 3, revokedAt: null });
  });

  it('never turns a customer account into staff', async () => {
    const prisma = fakePrisma({ id: 4, role: 'CUSTOMER', email: 'admin@example.com' });
    await expect(upsertStaffUser(prisma, INPUT)).rejects.toThrow(/customer/i);
    expect(prisma.user.update).not.toHaveBeenCalled();
  });
});

describe('validatePassword', () => {
  it('needs at least 12 characters', () => {
    expect(validatePassword('short')).toMatch(/12/);
    expect(validatePassword('a'.repeat(11))).toMatch(/12/);
    expect(validatePassword('a'.repeat(12))).toBeNull();
  });
  it('refuses a very long password', () => {
    expect(validatePassword('a'.repeat(300))).toBeTruthy();
  });
});
