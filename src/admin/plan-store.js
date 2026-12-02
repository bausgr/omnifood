// Pricing plans: the ordered-list store, with the price (a Decimal in the database) as text and
// without the best-value flag, which the page does not use.
import { createOrderedStore } from './ordered-store.js';

function toItem(row) {
  return { id: row.id, title: row.title, price: String(row.price), subtitle: row.subtitle, attributes: row.attributes, sortOrder: row.sortOrder };
}

export function createPlanStore(prisma) {
  const ordered = createOrderedStore(prisma, 'pricing');
  return {
    ...ordered,

    async list() {
      return (await ordered.list()).map(toItem);
    },

    async create(data) {
      return toItem(await ordered.create(data));
    },

    async update(id, data) {
      const row = await ordered.update(id, data);
      return row && toItem(row);
    },
  };
}
