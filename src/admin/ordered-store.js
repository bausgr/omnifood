// The store behind every plain "ordered list" block. Takes a Prisma client so tests can pass a fake.

// Prisma error codes: P2025 = row not found, P2002 = unique value taken, P2003 = a foreign key
// (a Restrict relation) blocks the change.
function translate(error, inUseMessage = 'This item is in use and cannot be deleted.') {
  if (error?.code === 'P2002') return Object.assign(new Error('An item with that value already exists.'), { code: 'IN_USE' });
  if (error?.code === 'P2003') return Object.assign(new Error(inUseMessage), { code: 'IN_USE' });
  return error;
}

async function attempt(work, inUseMessage) {
  try {
    return await work();
  } catch (error) {
    throw translate(error, inUseMessage);
  }
}

// The store contract of src/admin/block-router.js for a model with an integer `id` and a
// `sortOrder` column. `model` is the Prisma client's delegate name (for example 'feature');
// `inUseMessage` is what a delete blocked by a Restrict relation tells the editor.
export function createOrderedStore(prisma, model, { inUseMessage } = {}) {
  return {
    list() {
      return prisma[model].findMany({ orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }] });
    },

    // The new row goes last. Max + create run in one transaction.
    create(data) {
      return attempt(
        () =>
          prisma.$transaction(async (tx) => {
            const { _max } = await tx[model].aggregate({ _max: { sortOrder: true } });
            return tx[model].create({ data: { ...data, sortOrder: (_max.sortOrder ?? 0) + 1 } });
          }),
        inUseMessage,
      );
    },

    // The edited row, or null when it does not exist.
    async update(id, data) {
      try {
        return await prisma[model].update({ where: { id }, data });
      } catch (error) {
        if (error?.code === 'P2025') return null;
        throw translate(error, inUseMessage);
      }
    },

    // true when deleted, false when it did not exist.
    async remove(id) {
      try {
        await prisma[model].delete({ where: { id } });
        return true;
      } catch (error) {
        if (error?.code === 'P2025') return false;
        throw translate(error, inUseMessage);
      }
    },

    // `ids` is the complete list in its new order (the router checked that).
    reorder(ids) {
      return prisma.$transaction(ids.map((id, index) => prisma[model].update({ where: { id }, data: { sortOrder: index + 1 } })));
    },
  };
}
