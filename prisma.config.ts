import { defineConfig } from 'prisma/config';

// Prisma 7 does not load .env on its own. Node 22 can: ignore a missing file,
// so `prisma generate` still works on a fresh install (CI, postinstall).
try {
  process.loadEnvFile();
} catch {
  // no .env file
}

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx prisma/seed.ts',
  },
  datasource: {
    // Migrations use the direct connection. Empty string (not a throw) when unset.
    url: process.env.DIRECT_URL || process.env.DATABASE_URL || '',
  },
});
