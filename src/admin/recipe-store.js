// Recipes with their diet tags (the recipe_diet_types join table). Same contract as
// createOrderedStore, but items carry `dietTypeIds` and saving replaces the links in one transaction.
import { createOrderedStore } from './ordered-store.js';

const withDiets = { dietTypes: true };

function toItem(row) {
  return {
    id: row.id,
    title: row.title,
    imageUrl: row.imageUrl,
    calories: row.calories,
    nutriscore: row.nutriscore,
    rating: String(row.rating),
    ratingCount: row.ratingCount,
    sortOrder: row.sortOrder,
    dietTypeIds: row.dietTypes.map((link) => link.dietTypeId),
  };
}

async function requireDietTypes(db, ids) {
  if (ids.length === 0) return;
  const found = await db.dietType.count({ where: { id: { in: ids } } });
  if (found !== ids.length) {
    throw Object.assign(new Error('Unknown diet type.'), { code: 'INVALID', fields: { dietTypeIds: 'Choose diet types from the list.' } });
  }
}

export function createRecipeStore(prisma) {
  return {
    ...createOrderedStore(prisma, 'recipe'), // remove (links go with it) and reorder

    async list() {
      const rows = await prisma.recipe.findMany({ orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }], include: withDiets });
      return rows.map(toItem);
    },

    create({ dietTypeIds = [], ...data }) {
      return prisma.$transaction(async (tx) => {
        await requireDietTypes(tx, dietTypeIds);
        const { _max } = await tx.recipe.aggregate({ _max: { sortOrder: true } });
        const row = await tx.recipe.create({
          data: { ...data, sortOrder: (_max.sortOrder ?? 0) + 1, dietTypes: { create: dietTypeIds.map((dietTypeId) => ({ dietTypeId })) } },
          include: withDiets,
        });
        return toItem(row);
      });
    },

    // The diet links are replaced only when `dietTypeIds` is part of the edit. null = no such recipe.
    async update(id, { dietTypeIds, ...data }) {
      try {
        return await prisma.$transaction(async (tx) => {
          if (dietTypeIds) await requireDietTypes(tx, dietTypeIds);
          await tx.recipe.update({ where: { id }, data });
          if (dietTypeIds) {
            await tx.recipeDietType.deleteMany({ where: { recipeId: id } });
            if (dietTypeIds.length) {
              await tx.recipeDietType.createMany({ data: dietTypeIds.map((dietTypeId) => ({ recipeId: id, dietTypeId })) });
            }
          }
          return toItem(await tx.recipe.findUnique({ where: { id }, include: withDiets }));
        });
      } catch (error) {
        if (error?.code === 'P2025') return null;
        throw error;
      }
    },
  };
}
