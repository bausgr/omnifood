// The editable blocks of the home page, in sidebar order. The sidebar and the dashboard cards are
// both built from this list. `countKey` is the key in GET /api/admin/stats.
export const BLOCKS = [
  { page: 'features', href: 'features.html', icon: 'ribbon-outline', label: 'Logos', countKey: 'features', hint: '"As featured in" logos' },
  { page: 'steps', href: 'steps.html', icon: 'list-outline', label: 'How it works', countKey: 'steps', hint: 'The three steps with app screens' },
  { page: 'diets', href: 'diets.html', icon: 'leaf-outline', label: 'Diet types', countKey: 'diets', hint: 'Diet tags used on recipes' },
  { page: 'recipes', href: 'recipes.html', icon: 'restaurant-outline', label: 'Recipes', countKey: 'recipes', hint: 'Meal cards with photo and nutrition' },
  { page: 'testimonials', href: 'testimonials.html', icon: 'chatbubbles-outline', label: 'Testimonials', countKey: 'testimonials', hint: 'Customer quotes with photo' },
  { page: 'gallery', href: 'gallery.html', icon: 'images-outline', label: 'Gallery', countKey: 'gallery', hint: 'The customer photo gallery' },
  { page: 'plans', href: 'plans.html', icon: 'pricetag-outline', label: 'Pricing plans', countKey: 'plans', hint: 'Plans, prices and what they include' },
  { page: 'plan-features', href: 'plan-features.html', icon: 'sparkles-outline', label: 'Plan features', countKey: 'planFeatures', hint: 'The feature list under the plans' },
];

export const NAV = [
  { section: 'Overview' },
  { page: 'dashboard', href: 'dashboard.html', icon: 'speedometer-outline', label: 'Dashboard' },
  { section: 'Page content' },
  ...BLOCKS,
  { section: 'Administration' },
  { page: 'users', href: 'users.html', icon: 'people-outline', label: 'Users' },
  { page: 'customers', href: 'customers.html', icon: 'person-outline', label: 'Customers' },
];
