// Customers: a name and an optional photo (the only things the editor can change).
import { AVATAR_FOLDERS } from '../image-folders.js';
import { createValidator, imagePath, text } from '../validate.js';

export const validateCustomer = createValidator({
  name: (value) => text(value, { field: 'name', name: 'Name', max: 80 }),
  avatarUrl: (value, { images }) => imagePath(value, { field: 'avatarUrl', name: 'Photo', images, folders: AVATAR_FOLDERS, required: false }),
});
