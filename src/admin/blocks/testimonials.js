// Testimonials: the quote, whether it is shown, and the customer's name and photo.
import { createValidator, flag, imagePath, text } from '../validate.js';

export const validateTestimonial = createValidator({
  description: (value) => text(value, { field: 'description', name: 'Quote', max: 600 }),
  // A new testimonial is shown unless the form says otherwise.
  isShown: (value) => (value === undefined ? { value: true } : flag(value, { field: 'isShown', name: 'Shown on the page' })),
  customerName: (value) => text(value, { field: 'customerName', name: 'Customer name', max: 80 }),
  avatarUrl: (value, { images }) => imagePath(value, { field: 'avatarUrl', name: 'Customer photo', images, required: false }),
});
