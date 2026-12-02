// Testimonials. Each one belongs to a customer, which is a row of the `users` table: the editor
// changes the testimonial and only the customer's name and photo. It never touches a user's email,
// sign-up answer, confirmation, role or password, and never deletes a real sign-up.
import crypto from 'node:crypto';
import { createOrderedStore } from './ordered-store.js';

const withCustomer = { customer: true };
// Customers created for a testimonial get an address that cannot belong to a real sign-up.
const PLACEHOLDER_DOMAIN = '@example.invalid';

function toItem(row) {
  return {
    id: row.id,
    description: row.description,
    isShown: row.isShown,
    customerName: row.customer.name,
    avatarUrl: row.customer.avatarUrl,
    sortOrder: row.sortOrder,
  };
}

export function createTestimonialStore(prisma) {
  return {
    ...createOrderedStore(prisma, 'testimonial'), // reorder

    // Hidden testimonials are listed too (the page only shows the visible ones).
    async list() {
      const rows = await prisma.testimonial.findMany({ orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }], include: withCustomer });
      return rows.map(toItem);
    },

    create({ description, isShown, customerName, avatarUrl }) {
      return prisma.$transaction(async (tx) => {
        const customer = await tx.user.create({
          data: { name: customerName, email: `testimonial-${crypto.randomBytes(8).toString('hex')}${PLACEHOLDER_DOMAIN}`, avatarUrl },
        });
        const { _max } = await tx.testimonial.aggregate({ _max: { sortOrder: true } });
        const row = await tx.testimonial.create({
          data: { customerId: customer.id, description, isShown, sortOrder: (_max.sortOrder ?? 0) + 1 },
          include: withCustomer,
        });
        return toItem(row);
      });
    },

    // null = no such testimonial.
    update(id, { customerName, avatarUrl, ...own }) {
      return prisma.$transaction(async (tx) => {
        const current = await tx.testimonial.findUnique({ where: { id }, include: withCustomer });
        if (!current) return null;
        if (Object.keys(own).length) await tx.testimonial.update({ where: { id }, data: own });
        const customer = {};
        if (customerName !== undefined) customer.name = customerName;
        if (avatarUrl !== undefined) customer.avatarUrl = avatarUrl;
        // Only a CUSTOMER row: a testimonial pointing at a staff account must not rename it.
        if (Object.keys(customer).length) {
          const { count } = await tx.user.updateMany({ where: { id: current.customerId, role: 'CUSTOMER' }, data: customer });
          // Rolls the whole edit back: better an error than a "Saved." that changed nothing.
          if (count === 0) throw Object.assign(new Error('Not a customer row.'), { code: 'INVALID', fields: { customerName: 'This customer is a staff account and cannot be renamed here.' } });
        }
        return toItem(await tx.testimonial.findUnique({ where: { id }, include: withCustomer }));
      });
    },

    // true when deleted, false when it did not exist.
    remove(id) {
      return prisma.$transaction(async (tx) => {
        const current = await tx.testimonial.findUnique({ where: { id } });
        if (!current) return false;
        await tx.testimonial.delete({ where: { id } });
        const stillUsed = await tx.testimonial.count({ where: { customerId: current.customerId } });
        if (stillUsed === 0) {
          // Only a row this editor created: placeholder address, no password, no sign-up data.
          await tx.user.deleteMany({
            where: { id: current.customerId, email: { endsWith: PLACEHOLDER_DOMAIN }, passwordHash: null, heardFrom: null, confirmedAt: null },
          });
        }
        return true;
      });
    },
  };
}
