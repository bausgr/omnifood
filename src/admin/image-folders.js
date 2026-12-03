// Where each admin section keeps its pictures. An image field only accepts (and the upload box
// only writes) files inside its own section's folder under public/.
export const SECTION_FOLDERS = {
  features: 'img/logos/', // "As featured in" logos
  steps: 'img/app/', // "How it works" app screens
  recipes: 'img/meals/', // recipe photos
  gallery: 'img/gallery/', // the photo gallery
  users: 'img/users/', // photos of administrators and testimonial customers
};

// Photos of users. img/customers/ holds the ones that shipped with the seed content.
export const AVATAR_FOLDERS = ['img/users/', 'img/customers/'];
