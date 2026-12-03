// Recipe cards: title, photo, nutrition numbers, rating and diet tags.
import { SECTION_FOLDERS } from '../image-folders.js';
import { createValidator, decimal, idList, imagePath, text, wholeNumber } from '../validate.js';

export const validateRecipe = createValidator({
  title: (value) => text(value, { field: 'title', name: 'Title', max: 80 }),
  imageUrl: (value, { images }) => imagePath(value, { field: 'imageUrl', name: 'Photo', images, folders: [SECTION_FOLDERS.recipes] }),
  calories: (value) => wholeNumber(value, { field: 'calories', name: 'Calories', min: 0, max: 5000 }),
  nutriscore: (value) => wholeNumber(value, { field: 'nutriscore', name: 'NutriScore', min: 0, max: 100 }),
  rating: (value) => decimal(value, { field: 'rating', name: 'Rating', min: 0, max: 5, places: 1 }),
  ratingCount: (value) => wholeNumber(value, { field: 'ratingCount', name: 'Rating count', min: 0, max: 1_000_000 }),
  dietTypeIds: (value) => idList(value, { field: 'dietTypeIds', name: 'Diet types', max: 20 }),
});
