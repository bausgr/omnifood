import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cookieParser from 'cookie-parser';
import { createPageRenderer } from './lib/render-page.js';
import { createSignupRouter } from './routes/signup.js';
import { createAdminRouter } from './admin/routes.js';
import { adminSecurityHeaders, isAdminPath, issueCsrfCookie, publicSecurityHeaders } from './admin/security.js';

const ioniconsDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'node_modules', 'ionicons', 'dist');
const publicDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const pageDir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'page');

// `admin` is { auth, store }: without it nothing under /admin or /api/admin is mounted.
export function createApp({ config, brevo, users, content, admin, now = Date.now, ipLimit }) {
  const app = express();
  app.disable('x-powered-by');
  // Proxies in front of the server (config.trustProxy, 0 = none): with none trusted, a forged X-Forwarded-For can't dodge the limits.
  app.set('trust proxy', config.trustProxy || false);

  // The public page keeps its strict policy; /admin and /api/admin get their own (it also allows
  // the Tailwind Play CDN script).
  const publicHeaders = publicSecurityHeaders();
  const adminHeaders = adminSecurityHeaders();
  app.use((req, res, next) => (isAdminPath(req.path) ? adminHeaders : publicHeaders)(req, res, next));

  // The home page comes from the database, with src/page/index.html as the backup (it lives
  // outside public/ so Vercel's CDN cannot answer "/" with the static file). Without a content
  // source the file is sent as it is.
  const pageHtml = fs.readFileSync(path.join(pageDir, 'index.html'), 'utf8');
  const page = content ? createPageRenderer({ html: pageHtml, content }) : null;
  app.get(['/', '/index.html'], async (req, res) => {
    res.set('Cache-Control', 'no-cache');
    res.type('html').send(page ? await page.render() : pageHtml);
  });

  if (admin) {
    // The admin pages are static files; they get a CSRF cookie so the sign-in form can post.
    app.use('/admin', cookieParser(), issueCsrfCookie);
    app.use('/api/admin', createAdminRouter({ publicDir, ...admin, content, config, now }));
  }

  // Ionicons from the npm package, so no third-party script runs on the page.
  app.use('/vendor/ionicons', express.static(ioniconsDir));
  app.use(express.static(publicDir));

  app.use('/api', createSignupRouter({ config, brevo, users, now, ipLimit }));

  app.use('/api', (req, res) => {
    res.status(404).json({ error: 'Not found' });
  });

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    // Not the whole error: body-parser errors carry the raw request body (which can hold an email).
    console.error('Request failed:', err.type ?? err.name, err.status ?? '');
    res.status(err.status && err.status < 500 ? err.status : 500).json({
      error: err.status && err.status < 500 ? 'Bad request' : 'Something went wrong',
    });
  });

  return app;
}
