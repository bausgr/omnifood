// Testimonials. Each one points at a customer, which is a row of the `users` table (role CUSTOMER)
// chosen in the editor. The editor only reads the customer's name and photo: those are edited in
// the Customers section, never here, and a testimonial never creates, changes or deletes a user.
import { createOrderedStore } from './ordered-store.js';

const withCustomer = { customer: true };

function toItem(row) {
  return {
    id: row.id,
    description: row.description,
    isShown: row.isShown,
    customerId: row.customerId,
    customerName: row.customer.name,
    avatarUrl: row.customer.avatarUrl,
    sortOrder: row.sortOrder,
  };
}

// Only a customer (role CUSTOMER) can be shown in a testimonial; staff accounts cannot.
const BAD_CUSTOMER = Object.assign(new Error('Not a customer.'), { code: 'INVALID', fields: { customerId: 'Choose one of the customers.' } });

export function createTestimonialStore(prisma) {
  const requireCustomer = async (tx, customerId) => {
    const customer = await tx.user.findFirst({ where: { id: customerId, role: 'CUSTOMER' }, select: { id: true } });
    if (!customer) throw BAD_CUSTOMER;
  };

  return {
    ...createOrderedStore(prisma, 'testimonial'), // reorder

    // Hidden testimonials are listed too (the page only shows the visible ones).
    async list() {
      const rows = await prisma.testimonial.findMany({ orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }], include: withCustomer });
      return rows.map(toItem);
    },

    create({ description, isShown, customerId }) {
      return prisma.$transaction(async (tx) => {
        await requireCustomer(tx, customerId);
        const { _max } = await tx.testimonial.aggregate({ _max: { sortOrder: true } });
        const row = await tx.testimonial.create({
          data: { customerId, description, isShown, sortOrder: (_max.sortOrder ?? 0) + 1 },
          include: withCustomer,
        });
        return toItem(row);
      });
    },

    // null = no such testimonial.
    update(id, data) {
      return prisma.$transaction(async (tx) => {
        const current = await tx.testimonial.findUnique({ where: { id } });
        if (!current) return null;
        if (data.customerId !== undefined) await requireCustomer(tx, data.customerId);
        const row = await tx.testimonial.update({ where: { id }, data, include: withCustomer });
        return toItem(row);
      });
    },

    // true when deleted, false when it did not exist. The customer stays.
    remove(id) {
      return prisma.$transaction(async (tx) => {
        const current = await tx.testimonial.findUnique({ where: { id } });
        if (!current) return false;
        await tx.testimonial.delete({ where: { id } });
        return true;
      });
    },
  };
}
