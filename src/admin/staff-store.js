// Database access for the Users section: the administrator accounts (and any leftover rows of the
// retired VIEWER role, so they can be removed). Website sign-ups (role CUSTOMER) are never listed or
// touched. Takes a Prisma client so tests can pass a fake.
const STAFF_ROLES = ['ADMIN', 'VIEWER'];
const select = { id: true, name: true, email: true, role: true, isActive: true, createdAt: true };

export function createStaffStore(prisma) {
  const staffRow = (tx, id) => tx.user.findFirst({ where: { id, role: { in: STAFF_ROLES } }, select });

  // Throws LAST_ADMIN when `target` is an active administrator and no other active one would remain.
  // The active administrator rows are locked first (SELECT ... FOR UPDATE), so two admins removing
  // each other at the same moment are handled one after the other and the second one is refused.
  async function keepAnotherAdmin(tx, target) {
    if (target.role !== 'ADMIN' || !target.isActive) return;
    await tx.$queryRaw`SELECT id FROM users WHERE role = 'ADMIN' AND is_active = true FOR UPDATE`;
    const others = await tx.user.count({ where: { role: 'ADMIN', isActive: true, id: { not: target.id } } });
    if (others === 0) throw Object.assign(new Error('Last active administrator.'), { code: 'LAST_ADMIN' });
  }

  return {
    list() {
      return prisma.user.findMany({ where: { role: { in: STAFF_ROLES } }, select, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] });
    },

    get(id) {
      return staffRow(prisma, id);
    },

    // For "confirm with your own password": the hash never leaves the server.
    async passwordHashOf(id) {
      const row = await prisma.user.findUnique({ where: { id }, select: { passwordHash: true } });
      return row?.passwordHash ?? null;
    },

    // Every account created here is an ADMIN. Throws Prisma P2002 for a taken email.
    create({ name, email, passwordHash }) {
      return prisma.user.create({ data: { name, email, passwordHash, role: 'ADMIN', isActive: true }, select });
    },

    // data: any of name, email, isActive, passwordHash. null = no such staff row.
    // A new password, a new email or a deactivation signs the person out everywhere.
    update(id, data) {
      return prisma.$transaction(async (tx) => {
        const current = await staffRow(tx, id);
        if (!current) return null;
        if (data.isActive === false) await keepAnotherAdmin(tx, current);
        const updated = await tx.user.update({ where: { id }, data, select });
        if (data.passwordHash !== undefined || data.email !== undefined || data.isActive === false) {
          await tx.refreshToken.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } });
        }
        return updated;
      });
    },

    // true when deleted, false when there was no such staff row. Throws LAST_ADMIN (see above) or
    // Prisma P2003 when a testimonial uses the account.
    remove(id) {
      return prisma.$transaction(async (tx) => {
        const current = await staffRow(tx, id);
        if (!current) return false;
        await keepAnotherAdmin(tx, current);
        await tx.user.delete({ where: { id } });
        return true;
      });
    },
  };
}
