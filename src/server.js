import { loadConfig } from './config.js';
import { createApp } from './app.js';
import { createBrevoClient } from './lib/brevo.js';
import { createPrisma } from './db.js';
import { createContentSource } from './lib/content.js';
import { createUsersStore } from './lib/users-store.js';
import { createAuthStore } from './admin/auth-store.js';
import { createAdminStore } from './admin/store.js';
import { createStaffStore } from './admin/staff-store.js';

let config;
try {
  config = loadConfig();
} catch (error) {
  console.error(error.message);
  console.error('Copy .env.example to .env and fill in the values.');
  process.exit(1);
}

const brevo = createBrevoClient({ apiKey: config.brevo.apiKey });
const prisma = createPrisma(config.databaseUrl);
const users = createUsersStore(prisma);
const content = createContentSource(prisma);
const admin = { auth: createAuthStore(prisma), store: createAdminStore(prisma), staff: createStaffStore(prisma) };
const app = createApp({ config, brevo, users, content, admin });

// Express 5 passes listen errors (for example a port already in use) to the callback.
app.listen(config.port, (error) => {
  if (error) {
    console.error(`Could not start the server: ${error.message}`);
    process.exit(1);
  }
  console.log(`Omnifood running at http://localhost:${config.port}`);
});
