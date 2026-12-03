// The feature list under the pricing plans: a title and a description. The icons are fixed on the page.
import { createValidator, text } from '../validate.js';

export const validatePlanFeature = createValidator({
  title: (value) => text(value, { field: 'title', name: 'Title', max: 60 }),
  description: (value) => text(value, { field: 'description', name: 'Description', max: 200 }),
});
