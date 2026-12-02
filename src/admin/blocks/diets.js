// Diet types: the tags shown on recipes (the title is unique).
import { createValidator, text } from '../validate.js';

export const validateDiet = createValidator({
  title: (value) => text(value, { field: 'title', name: 'Title', max: 40 }),
});
