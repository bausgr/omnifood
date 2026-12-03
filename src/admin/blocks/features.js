// "As featured in" logos: a name (the image's alt text) and a logo file.
import { SECTION_FOLDERS } from '../image-folders.js';
import { createValidator, imagePath, text } from '../validate.js';

export const validateFeature = createValidator({
  name: (value) => text(value, { field: 'name', name: 'Name', max: 80 }),
  logoUrl: (value, { images }) => imagePath(value, { field: 'logoUrl', name: 'Logo', images, folders: [SECTION_FOLDERS.features] }),
});
