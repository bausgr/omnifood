import type { PrismaClient } from '../src/generated/prisma/client.js';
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
} from './seed-data.js';

// The seed wipes and rewrites the content tables, so it must never run against production.
export function assertNotProduction(env: NodeJS.ProcessEnv): void {
  if (env.NODE_ENV === 'production') {
    throw new Error('Refusing to seed: NODE_ENV is production.');
  }
}

// Content tables are replaced; users are only upserted by email, never deleted,
// so people who signed up through the form survive a re-seed.
export async function seedDatabase(prisma: PrismaClient): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await tx.recipeDietType.deleteMany();
    await tx.recipe.deleteMany();
    await tx.dietType.deleteMany();
    await tx.testimonial.deleteMany();
    await tx.testimonialImage.deleteMany();
    await tx.feature.deleteMany();
    await tx.howItWorksStep.deleteMany();
    await tx.pricing.deleteMany();
    await tx.pricingFeature.deleteMany();

    for (const user of users) {
      await tx.user.upsert({
        where: { email: user.email },
        update: { name: user.name, role: user.role, avatarUrl: user.avatarUrl },
        create: { name: user.name, email: user.email, role: user.role, avatarUrl: user.avatarUrl },
      });
    }

    await tx.feature.createMany({ data: features });
    await tx.howItWorksStep.createMany({ data: howItWorks });
    await tx.dietType.createMany({ data: dietTypes });
    for (const { dietTitles, ...recipe } of recipes) {
      await tx.recipe.create({
        data: {
          ...recipe,
          dietTypes: { create: dietTitles.map((title) => ({ dietType: { connect: { title } } })) },
        },
      });
    }
    for (const { customerEmail, ...testimonial } of testimonials) {
      await tx.testimonial.create({ data: { ...testimonial, customer: { connect: { email: customerEmail } } } });
    }
    await tx.testimonialImage.createMany({ data: galleryImages });
    await tx.pricing.createMany({ data: pricing });
    await tx.pricingFeature.createMany({ data: pricingFeatures });
  });
}
