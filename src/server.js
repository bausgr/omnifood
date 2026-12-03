import express from 'express';
import { loadConfig } from './config.js';
import { createApp } from './create-app.js';
import { createBrevoClient } from './lib/brevo.js';
import { createPrisma } from './db.js';
import { createContentSource } from './lib/content.js';
import { createUsersStore } from './lib/users-store.js';
import { createAuthStore } from './admin/auth-store.js';
import { createAdminStore } from './admin/store.js';
import { createStaffStore } from './admin/staff-store.js';

// This is the only file Vercel may pick as the entry (the app factory lives in create-app.js, a
// name it ignores), so it default-exports the app. Vercel runs the exported app itself; locally
// the server listens on a port.
let config;
try {
  config = loadConfig();
} catch (error) {
  console.error(error.message);
  if (process.env.VERCEL) throw error;
  console.error('Copy .env.example to .env and fill in the values.');
  process.exit(1);
}

const brevo = createBrevoClient({ apiKey: config.brevo.apiKey });
const prisma = createPrisma(config.databaseUrl);
const users = createUsersStore(prisma);
const content = createContentSource(prisma);
const admin = { auth: createAuthStore(prisma), store: createAdminStore(prisma), staff: createStaffStore(prisma) };
// Vercel only accepts an entry file that imports express itself, so the app built by
// createApp() is mounted on a thin outer express app (its own settings, such as trust proxy, still apply).
const app = express();
app.disable('x-powered-by');
app.use(createApp({ config, brevo, users, content, admin }));

if (!process.env.VERCEL) {
  // Express 5 passes listen errors (for example a port already in use) to the callback.
  app.listen(config.port, (error) => {
    if (error) {
      console.error(`Could not start the server: ${error.message}`);
      process.exit(1);
    }
    console.log(`Omnifood running at http://localhost:${config.port}`);
  });
}

export default app;
