// Testimonials: the quote, whether it is shown, and which customer (a user) said it. The
// customer's name and photo are edited in the Customers section.
import { createValidator, flag, text, wholeNumber } from '../validate.js';

export const validateTestimonial = createValidator({
  description: (value) => text(value, { field: 'description', name: 'Quote', max: 600 }),
  // A new testimonial is shown unless the form says otherwise.
  isShown: (value) => (value === undefined ? { value: true } : flag(value, { field: 'isShown', name: 'Shown on the page' })),
  customerId: (value) => {
    if (value === undefined || value === null || value === '') return { error: 'Choose a customer.' };
    const result = wholeNumber(value, { field: 'customerId', name: 'Customer', min: 1, max: 999_999_999 });
    return result.error ? { error: 'Choose one of the customers.' } : result;
  },
});
