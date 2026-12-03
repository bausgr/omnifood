// Every editable block: its URL path under /api/admin, its key in the admin store, its validator.
import { validateCustomer } from './customers.js';
import { validateDiet } from './diets.js';
import { validateFeature } from './features.js';
import { validateGalleryImage } from './gallery.js';
import { validatePlan } from './plans.js';
import { validatePlanFeature } from './plan-features.js';
import { validateRecipe } from './recipes.js';
import { validateStep } from './steps.js';
import { validateTestimonial } from './testimonials.js';

export const blocks = [
  { path: 'features', storeKey: 'features', validate: validateFeature },
  { path: 'steps', storeKey: 'steps', validate: validateStep },
  { path: 'diets', storeKey: 'diets', validate: validateDiet },
  { path: 'recipes', storeKey: 'recipes', validate: validateRecipe },
  { path: 'testimonials', storeKey: 'testimonials', validate: validateTestimonial },
  { path: 'gallery', storeKey: 'gallery', validate: validateGalleryImage },
  { path: 'plans', storeKey: 'plans', validate: validatePlan },
  { path: 'plan-features', storeKey: 'planFeatures', validate: validatePlanFeature },
  // Name and photo of the users shown in testimonials: no reordering, no deleting.
  { path: 'customers', storeKey: 'customers', validate: validateCustomer, options: { reorderable: false, deletable: false } },
];
