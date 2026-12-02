// Pricing plans: title, monthly price, a short subtitle and the list of what the plan includes.
// In the list, **text** marks bold parts, and a blank line is an empty spacer (the page lines the plans up with it).
import { createValidator, decimal, lines, text } from '../validate.js';

export const validatePlan = createValidator({
  title: (value) => text(value, { field: 'title', name: 'Title', max: 40 }),
  price: (value) => decimal(value, { field: 'price', name: 'Price', min: 0, max: 9999.99, places: 2 }),
  subtitle: (value) => text(value, { field: 'subtitle', name: 'Subtitle', max: 120, required: false }),
  attributes: (value) => lines(value, { field: 'attributes', name: 'Included items', min: 1, max: 10, maxLength: 120 }),
});
