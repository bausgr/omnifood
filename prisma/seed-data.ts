// Dummy content for the database: exactly what public/index.html shows today.
// Plain data, no Prisma import, so tests can check it without a database.
// Image paths are relative to public/. Prices are strings (Prisma Decimal).

export type SeedUser = {
  name: string;
  email: string;
  role: 'ADMIN' | 'CUSTOMER';
  avatarUrl: string | null;
};

export const users: SeedUser[] = [
  { name: 'Chris Vasdaris', email: 'cvasdaris@gmail.com', role: 'ADMIN', avatarUrl: null },
  { name: 'Dave Bryson', email: 'dave.bryson@example.com', role: 'CUSTOMER', avatarUrl: 'img/customers/dave.jpg' },
  { name: 'Ben Hadley', email: 'ben.hadley@example.com', role: 'CUSTOMER', avatarUrl: 'img/customers/ben.jpg' },
  { name: 'Steve Miller', email: 'steve.miller@example.com', role: 'CUSTOMER', avatarUrl: 'img/customers/steve.jpg' },
  { name: 'Hannah Smith', email: 'hannah.smith@example.com', role: 'CUSTOMER', avatarUrl: 'img/customers/hannah.jpg' },
];

// "As featured in" logos
export const features = [
  { name: 'TechCrunch', logoUrl: 'img/logos/techcrunch.png', sortOrder: 1 },
  { name: 'Business Insider', logoUrl: 'img/logos/business-insider.png', sortOrder: 2 },
  { name: 'The New York Times', logoUrl: 'img/logos/the-new-york-times.png', sortOrder: 3 },
  { name: 'Forbes', logoUrl: 'img/logos/forbes.png', sortOrder: 4 },
  { name: 'USA Today', logoUrl: 'img/logos/usa-today.png', sortOrder: 5 },
];

export const howItWorks = [
  {
    title: 'Tell us what you like (and what not)',
    description:
      'Never again waste time thinking about what to eat! Omnifood AI will create a 100% personalized weekly meal plan just for you. It makes sure you get all the nutrients and vitamins you need, no matter what diet you follow!',
    imageUrl: 'img/app/app-screen-1.png',
    sortOrder: 1,
  },
  {
    title: 'Approve your weekly meal plan',
    description:
      'Once per week, approve the meal plan generated for you by Omnifood AI. You can change ingredients, swap entire meals, or even add your own recipes.',
    imageUrl: 'img/app/app-screen-2.png',
    sortOrder: 2,
  },
  {
    title: 'Receive meals at convenient time',
    description:
      'Best chefs in town will cook your selected meal every day, and we will deliver it to your door whenever works best for you. You can change delivery schedule and address daily!',
    imageUrl: 'img/app/app-screen-3.png',
    sortOrder: 3,
  },
];

export const dietTypes = [
  'Vegetarian',
  'Vegan',
  'Pescatarian',
  'Gluten-free',
  'Lactose-free',
  'Keto',
  'Paleo',
  'Low FODMAP',
  'Kid-friendly',
].map((title, index) => ({ title, sortOrder: index + 1 }));

export const recipes = [
  {
    title: 'Japanese Gyozas',
    imageUrl: 'img/meals/meal-1.jpg',
    calories: 650,
    nutriscore: 74,
    rating: '4.9',
    ratingCount: 537,
    sortOrder: 1,
    dietTitles: ['Vegetarian'],
  },
  {
    title: 'Avocado Salad',
    imageUrl: 'img/meals/meal-2.jpg',
    calories: 400,
    nutriscore: 92,
    rating: '4.8',
    ratingCount: 441,
    sortOrder: 2,
    dietTitles: ['Vegan', 'Paleo'],
  },
];

export const testimonials = [
  {
    customerEmail: 'dave.bryson@example.com',
    description:
      'Inexpensive, healthy and great-tasting meals, without even having to order manually! It feels truly magical.',
    sortOrder: 1,
    isShown: true,
  },
  {
    customerEmail: 'ben.hadley@example.com',
    description:
      "The AI algorithm is crazy good, it chooses the right meals for me every time. It's amazing not to worry about food anymore!",
    sortOrder: 2,
    isShown: true,
  },
  {
    customerEmail: 'steve.miller@example.com',
    description:
      "Omnifood is a life saver! I just started a company, so there's no time for cooking. I couldn't live without my daily meals now!",
    sortOrder: 3,
    isShown: true,
  },
  {
    customerEmail: 'hannah.smith@example.com',
    description:
      'I got Omnifood for the whole family, and it frees up so much time! Plus, everything is organic and vegan and without plastic.',
    sortOrder: 4,
    isShown: true,
  },
];

export const galleryImages = Array.from({ length: 12 }, (_, index) => ({
  imageUrl: `img/gallery/gallery-${index + 1}.jpg`,
  sortOrder: index + 1,
}));

export const pricing = [
  {
    title: 'Starter',
    price: '399.00',
    subtitle: "per month. That's just $13 per meal!",
    // "**…**" marks bold parts; the empty last item is the layout spacer the page has today.
    attributes: ['1 meal per day', 'Order from 11am to 9pm', 'Delivery is free', ''],
    isBestValue: false,
    sortOrder: 1,
  },
  {
    title: 'Complete',
    price: '649.00',
    subtitle: "per month. That's just $11 per meal!",
    attributes: ['**2 meals** per day', 'Order **24/7**', 'Delivery is free', 'Get access to latest recipes'],
    isBestValue: true,
    sortOrder: 2,
  },
];

// "Both plans include the following" (icon = Ionicons name)
export const pricingFeatures = [
  {
    icon: 'infinite-outline',
    title: 'Never cook again!',
    description: 'Our subscriptions cover 365 days per year, even including major holidays.',
    sortOrder: 1,
  },
  {
    icon: 'nutrition-outline',
    title: 'Local and organic',
    description: 'Our cooks only use local, fresh, and organic products to prepare your meals.',
    sortOrder: 2,
  },
  {
    icon: 'leaf-outline',
    title: 'No waste',
    description: 'All our partners only use reusable containers to package all your meals.',
    sortOrder: 3,
  },
  {
    icon: 'pause-outline',
    title: 'Pause anytime',
    description: 'Going on vacation? Just pause your subscription, and we refund unused days.',
    sortOrder: 4,
  },
];
