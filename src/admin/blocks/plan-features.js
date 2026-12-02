// The feature list under the pricing plans: an Ionicons icon name, a title and a description.
import { createValidator, iconName, text } from '../validate.js';

export const validatePlanFeature = createValidator({
  icon: (value) => iconName(value, { field: 'icon', name: 'Icon' }),
  title: (value) => text(value, { field: 'title', name: 'Title', max: 60 }),
  description: (value) => text(value, { field: 'description', name: 'Description', max: 200 }),
});
