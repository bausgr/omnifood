// Database access for the admin sign-in. Takes a Prisma client so tests can pass a fake.

const userFields = { id: true, name: true, email: true, role: true, passwordHash: true, isActive: true };

export function createAuthStore(prisma) {
  return {
    findUserByEmail(email) {
      return prisma.user.findUnique({ where: { email }, select: userFields });
    },

    findUserById(id) {
      return prisma.user.findUnique({ where: { id }, select: userFields });
    },

    async saveRefreshToken({ userId, tokenHash, expiresAt, createdAt }) {
      await prisma.refreshToken.create({ data: { userId, tokenHash, expiresAt, createdAt } });
    },

    // The token row with its user attached, or null.
    findRefreshToken(tokenHash) {
      return prisma.refreshToken.findUnique({ where: { tokenHash }, include: { user: { select: userFields } } });
    },

    // Conditional update: of two concurrent refreshes with the same token only one gets `true`,
    // so the loser can be treated as token reuse.
    async revokeRefreshToken(tokenHash) {
      const { count } = await prisma.refreshToken.updateMany({
        where: { tokenHash, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      return count === 1;
    },

    async revokeAllRefreshTokens(userId) {
      await prisma.refreshToken.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
    },
  };
}
