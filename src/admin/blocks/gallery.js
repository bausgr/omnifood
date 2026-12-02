// The customer photo gallery: just a picture per item.
import { createValidator, imagePath } from '../validate.js';

export const validateGalleryImage = createValidator({
  imageUrl: (value, { images }) => imagePath(value, { field: 'imageUrl', name: 'Picture', images }),
});
