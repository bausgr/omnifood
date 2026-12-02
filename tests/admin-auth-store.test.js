import { describe, it, expect, vi } from 'vitest';
import { createAuthStore } from '../src/admin/auth-store.js';

function fakePrisma({ updateCount = 1 } = {}) {
  return {
    user: { findUnique: vi.fn(async () => ({ id: 1 })) },
    refreshToken: {
      create: vi.fn(async () => ({})),
      findUnique: vi.fn(async () => ({ id: 9, user: { id: 1 } })),
      updateMany: vi.fn(async () => ({ count: updateCount })),
    },
  };
}

describe('createAuthStore', () => {
  it('looks users up by email and by id, selecting only the sign-in fields', async () => {
    const prisma = fakePrisma();
    const store = createAuthStore(prisma);
    await store.findUserByEmail('a@b.com');
    await store.findUserById(4);
    const [byEmail, byId] = prisma.user.findUnique.mock.calls.map(([args]) => args);
    expect(byEmail.where).toEqual({ email: 'a@b.com' });
    expect(byId.where).toEqual({ id: 4 });
    expect(Object.keys(byEmail.select).sort()).toEqual(['email', 'id', 'isActive', 'name', 'passwordHash', 'role']);
  });

  it('stores a refresh token with its hash, expiry and creation time', async () => {
    const prisma = fakePrisma();
    const createdAt = new Date('2026-12-02T10:00:00Z');
    const expiresAt = new Date('2026-12-09T10:00:00Z');
    await createAuthStore(prisma).saveRefreshToken({ userId: 1, tokenHash: 'h', expiresAt, createdAt });
    expect(prisma.refreshToken.create).toHaveBeenCalledWith({ data: { userId: 1, tokenHash: 'h', expiresAt, createdAt } });
  });

  it('finds a refresh token together with its user', async () => {
    const prisma = fakePrisma();
    const found = await createAuthStore(prisma).findRefreshToken('h');
    expect(prisma.refreshToken.findUnique.mock.calls[0][0].where).toEqual({ tokenHash: 'h' });
    expect(found.user).toEqual({ id: 1 });
  });

  it('revokes only a token that is not revoked yet, and says whether it did', async () => {
    const won = createAuthStore(fakePrisma({ updateCount: 1 }));
    const lost = createAuthStore(fakePrisma({ updateCount: 0 }));
    expect(await won.revokeRefreshToken('h')).toBe(true);
    expect(await lost.revokeRefreshToken('h')).toBe(false);
    const prisma = fakePrisma();
    await createAuthStore(prisma).revokeRefreshToken('h');
    expect(prisma.refreshToken.updateMany.mock.calls[0][0].where).toEqual({ tokenHash: 'h', revokedAt: null });
  });

  it('revokes every open token of a user', async () => {
    const prisma = fakePrisma();
    await createAuthStore(prisma).revokeAllRefreshTokens(3);
    expect(prisma.refreshToken.updateMany.mock.calls[0][0].where).toEqual({ userId: 3, revokedAt: null });
  });
});
