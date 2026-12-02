import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  dietTypes,
  features,
  galleryImages,
  howItWorks,
  pricing,
  pricingFeatures,
  recipes,
  testimonials,
  users,
} from '../prisma/seed-data.js';

const publicDir = path.join(import.meta.dirname, '..', 'public');

function expectSortOrder(list: { sortOrder: number }[]) {
  expect(list.map((item) => item.sortOrder)).toEqual(list.map((_, index) => index + 1));
}

describe('seed data', () => {
  it('has the row counts of the current page', () => {
    expect(users).toHaveLength(5);
    expect(features).toHaveLength(5);
    expect(howItWorks).toHaveLength(3);
    expect(dietTypes).toHaveLength(9);
    expect(recipes).toHaveLength(2);
    expect(testimonials).toHaveLength(4);
    expect(galleryImages).toHaveLength(12);
    expect(pricing).toHaveLength(2);
    expect(pricingFeatures).toHaveLength(4);
  });

  it('numbers sort_order 1..n without gaps in every ordered list', () => {
    for (const list of [features, howItWorks, dietTypes, recipes, testimonials, galleryImages, pricing, pricingFeatures]) {
      expectSortOrder(list);
    }
  });

  it('gives every recipe diet a matching diet type, and Avocado Salad Vegan + Paleo', () => {
    const titles = new Set(dietTypes.map((diet) => diet.title));
    for (const recipe of recipes) {
      for (const title of recipe.dietTitles) expect(titles.has(title)).toBe(true);
    }
    expect(recipes.find((recipe) => recipe.title === 'Avocado Salad')?.dietTitles).toEqual(['Vegan', 'Paleo']);
    expect(recipes.find((recipe) => recipe.title === 'Japanese Gyozas')?.dietTitles).toEqual(['Vegetarian']);
  });

  it('has exactly one admin (Chris) and unique emails', () => {
    const admins = users.filter((user) => user.role === 'ADMIN');
    expect(admins).toHaveLength(1);
    expect(admins[0].email).toBe('cvasdaris@gmail.com');
    expect(new Set(users.map((user) => user.email)).size).toBe(users.length);
  });

  it('links every testimonial to an existing customer', () => {
    const customers = new Set(users.filter((user) => user.role === 'CUSTOMER').map((user) => user.email));
    for (const testimonial of testimonials) expect(customers.has(testimonial.customerEmail)).toBe(true);
  });

  it('marks only Complete as best value, with the page prices', () => {
    expect(pricing.filter((plan) => plan.isBestValue).map((plan) => plan.title)).toEqual(['Complete']);
    expect(pricing.find((plan) => plan.title === 'Starter')?.price).toBe('399.00');
    expect(pricing.find((plan) => plan.title === 'Complete')?.price).toBe('649.00');
  });

  it('only references image files that exist under public/', () => {
    const paths = [
      ...users.map((user) => user.avatarUrl),
      ...features.map((feature) => feature.logoUrl),
      ...howItWorks.map((step) => step.imageUrl),
      ...recipes.map((recipe) => recipe.imageUrl),
      ...galleryImages.map((image) => image.imageUrl),
    ].filter((value): value is string => value !== null);
    expect(paths.length).toBeGreaterThan(20);
    for (const imagePath of paths) {
      expect(fs.existsSync(path.join(publicDir, imagePath)), imagePath).toBe(true);
    }
  });
});
