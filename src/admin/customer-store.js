// Database access for the Customers section: users with role CUSTOMER (website sign-ups and
// the people shown in testimonials). Only the name and the photo can be changed here: never the
// email, the role, the password or the sign-up data, and a customer is never deleted.
// Staff accounts are never listed or touched. Takes a Prisma client so tests can pass a fake.
import crypto from 'node:crypto';

const select = { id: true, name: true, email: true, avatarUrl: true };
// Customers added here get an address that cannot belong to a real sign-up.
const PLACEHOLDER_DOMAIN = '@example.invalid';

export function createCustomerStore(prisma) {
  return {
    list() {
      return prisma.user.findMany({ where: { role: 'CUSTOMER' }, select, orderBy: [{ name: 'asc' }, { id: 'asc' }] });
    },

    create({ name, avatarUrl }) {
      return prisma.user.create({
        data: { name, avatarUrl, role: 'CUSTOMER', email: `customer-${crypto.randomBytes(8).toString('hex')}${PLACEHOLDER_DOMAIN}` },
        select,
      });
    },

    // data: name and/or avatarUrl. null = no such customer.
    async update(id, data) {
      const { count } = await prisma.user.updateMany({ where: { id, role: 'CUSTOMER' }, data });
      if (count === 0) return null;
      return prisma.user.findFirst({ where: { id, role: 'CUSTOMER' }, select });
    },
  };
}
