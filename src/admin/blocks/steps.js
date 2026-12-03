// "How it works": a title, a short description and the app screen shown next to it.
import { SECTION_FOLDERS } from '../image-folders.js';
import { createValidator, imagePath, text } from '../validate.js';

export const validateStep = createValidator({
  title: (value) => text(value, { field: 'title', name: 'Title', max: 80 }),
  description: (value) => text(value, { field: 'description', name: 'Description', max: 500 }),
  imageUrl: (value, { images }) => imagePath(value, { field: 'imageUrl', name: 'Picture', images, folders: [SECTION_FOLDERS.steps] }),
});
