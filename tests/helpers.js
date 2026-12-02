import { vi } from 'vitest';
import * as seed from '../prisma/seed-data.js';

export function testConfig(overrides = {}) {
  return {
    port: 3000,
    baseUrl: 'http://localhost:3000',
    tokenSecret: 'x'.repeat(43),
    jwtSecret: 'j'.repeat(32),
    brevo: {
      apiKey: 'test-api-key',
      listId: 7,
      senderEmail: 'sender@example.com',
      senderName: 'Omnifood',
    },
    ...overrides,
  };
}

export function validEnv(overrides = {}) {
  return {
    PORT: '3000',
    BASE_URL: 'http://localhost:3000',
    TOKEN_SECRET: 'y'.repeat(32),
    JWT_SECRET: 'j'.repeat(32),
    BREVO_API_KEY: 'key',
    BREVO_LIST_ID: '7',
    BREVO_SENDER_EMAIL: 'sender@example.com',
    BREVO_SENDER_NAME: 'Omnifood',
    DATABASE_URL: 'postgresql://user:pw@localhost:5432/omnifood',
    ...overrides,
  };
}

export function fakeUsers() {
  return {
    recordSignup: vi.fn(async () => {}),
    markConfirmed: vi.fn(async () => {}),
  };
}

// The seed data in the shape src/lib/content.js returns (what the page is rendered from).
export function contentFromSeed() {
  const customers = new Map(seed.users.map((user) => [user.email, user]));
  return {
    features: seed.features.map(({ name, logoUrl }) => ({ name, logoUrl })),
    steps: seed.howItWorks.map(({ title, description, imageUrl }) => ({ title, description, imageUrl })),
    diets: seed.dietTypes.map(({ title }) => ({ title })),
    recipes: seed.recipes.map(({ title, imageUrl, calories, nutriscore, rating, ratingCount, dietTitles }) => ({
      title,
      imageUrl,
      calories,
      nutriscore,
      rating,
      ratingCount,
      dietTitles: [...dietTitles],
    })),
    testimonials: seed.testimonials.map((item) => ({
      description: item.description,
      customerName: customers.get(item.customerEmail).name,
      avatarUrl: customers.get(item.customerEmail).avatarUrl,
    })),
    gallery: seed.galleryImages.map(({ imageUrl }) => ({ imageUrl })),
    plans: seed.pricing.map(({ title, price, subtitle, attributes }) => ({ title, price, subtitle, attributes: [...attributes] })),
    planFeatures: seed.pricingFeatures.map(({ icon, title, description }) => ({ icon, title, description })),
  };
}
