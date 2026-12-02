import { createPrisma } from '../src/db.js';
import { assertNotProduction, seedDatabase } from './seed-lib.js';

assertNotProduction(process.env);

const databaseUrl = process.env.DATABASE_URL_POOLED || process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error('DATABASE_URL is missing. Fill it in .env first.');
}

const prisma = createPrisma(databaseUrl);
try {
  await seedDatabase(prisma);
  console.log('Seeded the Omnifood database.');
} finally {
  await prisma.$disconnect();
}
