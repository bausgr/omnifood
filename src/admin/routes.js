// Everything under /api/admin. Middleware order matters: the limiters run before the body parser
// and the CSRF check on purpose, so malformed and forged requests are counted too.
import express from 'express';
import cookieParser from 'cookie-parser';
import { createAuthRouter } from './auth-routes.js';
import { blocks } from './blocks/index.js';
import { createBlockRouter } from './block-router.js';
import { createImageChecker } from './images.js';
import { requireAdmin, requireAuth } from './middleware.js';
import { createUploadRouter } from './uploads.js';
import { createUsersRouter } from './users-routes.js';
import { createLimiter, csrfProtection, issueCsrfCookie } from './security.js';

export function createAdminRouter({ auth, store, staff, content, config, publicDir, now = Date.now }) {
  const router = express.Router();
  const images = createImageChecker({ publicDir });

  router.use(createLimiter({ windowMs: 60_000, limit: 300 }));
  router.use('/auth/login', createLimiter({ windowMs: 15 * 60_000, limit: 10, skipSuccessful: true }));
  router.use('/auth/refresh', createLimiter({ windowMs: 60_000, limit: 30 }));
  router.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  router.use(express.json({ limit: '100kb' }));
  router.use(cookieParser());
  router.use(issueCsrfCookie);
  router.use(csrfProtection);

  router.use('/auth', createAuthRouter({ auth, config, now }));

  // Everything below needs a signed-in ADMIN. The guard is per route (not router.use),
  // so an unknown path still answers 404 instead of 401.
  const signedIn = requireAuth({ auth, config, now });

  router.get('/stats', signedIn, async (req, res) => {
    res.json({ counts: await store.counts() });
  });

  // The upload box of the forms: one picture into the folder of its own section.
  router.use('/uploads', createUploadRouter({ publicDir, signedIn, blobToken: config.blobToken }));

  // Administrator accounts: every method, reading included, is for ADMIN only.
  router.use('/users', signedIn, requireAdmin, createUsersRouter({ staff, images }));

  for (const block of blocks) {
    router.use(`/${block.path}`, signedIn, createBlockRouter({ store: store[block.storeKey], validate: block.validate, content, images, ...block.options }));
  }

  return router;
}
