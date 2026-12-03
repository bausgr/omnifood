// All database access of the content editors. Takes a Prisma client so tests can pass a fake.
import { createCustomerStore } from './customer-store.js';
import { createOrderedStore } from './ordered-store.js';
import { createPlanStore } from './plan-store.js';
import { createRecipeStore } from './recipe-store.js';
import { createTestimonialStore } from './testimonial-store.js';

// Re-exported so callers can build a store for one model on its own.
export { createOrderedStore };

export function createAdminStore(prisma) {
  return {
    features: createOrderedStore(prisma, 'feature'),
    steps: createOrderedStore(prisma, 'howItWorksStep'),
    diets: createOrderedStore(prisma, 'dietType', { inUseMessage: 'Recipes still use this diet type. Remove it from those recipes first.' }),
    recipes: createRecipeStore(prisma),
    testimonials: createTestimonialStore(prisma),
    gallery: createOrderedStore(prisma, 'testimonialImage'),
    plans: createPlanStore(prisma),
    planFeatures: createOrderedStore(prisma, 'pricingFeature'),
    customers: createCustomerStore(prisma),

    // Item count of every block, under the keys the dashboard cards use.
    async counts() {
      const [features, steps, diets, recipes, testimonials, gallery, plans, planFeatures] = await Promise.all([
        prisma.feature.count(),
        prisma.howItWorksStep.count(),
        prisma.dietType.count(),
        prisma.recipe.count(),
        prisma.testimonial.count(),
        prisma.testimonialImage.count(),
        prisma.pricing.count(),
        prisma.pricingFeature.count(),
      ]);
      return { features, steps, diets, recipes, testimonials, gallery, plans, planFeatures };
    },
  };
}
