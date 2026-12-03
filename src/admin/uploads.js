// POST /api/admin/uploads/:section: the upload box of the admin forms. The browser sends the raw
// bytes of one picture; the server decides the type from the bytes (never from the file name or
// the Content-Type the browser claims), picks a random file name, and saves it in that section's
// folder. Mounted behind requireAuth, the CSRF check and the admin rate limit (see routes.js).
//
// Storage: the local disk (public/img/<section>/) in development; Vercel Blob when
// BLOB_READ_WRITE_TOKEN is set (Vercel has no persistent disk). Replaced pictures are never deleted.
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import express from 'express';
import { createLimiter } from './security.js';
import { SECTION_FOLDERS } from './image-folders.js';

export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024; // Vercel's request body limit is 4.5 MB
const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const MESSAGE = 'Choose a JPEG, PNG, WebP or GIF picture of at most 4 MB.';

// The extension for the bytes of a supported picture, or null. SVG is deliberately not supported
// (it can carry scripts).
export function sniffImageType(buffer) {
  if (buffer.length < 12) return null;
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'jpg';
  if (buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  const head = buffer.subarray(0, 6).toString('latin1');
  if (head === 'GIF87a' || head === 'GIF89a') return 'gif';
  if (buffer.subarray(0, 4).toString('latin1') === 'RIFF' && buffer.subarray(8, 12).toString('latin1') === 'WEBP') return 'webp';
  return null;
}

const CONTENT_TYPES = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif' };

// `blobToken`: the Vercel Blob read-write token. Set (on Vercel) → pictures go to Blob; empty
// (local development) → they are written under public/.
export function createUploadRouter({ publicDir, signedIn, blobToken = '' }) {
  const router = express.Router();

  router.post(
    '/:section',
    createLimiter({ windowMs: 15 * 60_000, limit: 30 }),
    signedIn,
    (req, res, next) => {
      if (!Object.hasOwn(SECTION_FOLDERS, req.params.section)) return res.status(404).json({ error: 'Not found' });
      return next();
    },
    express.raw({ type: ACCEPTED_TYPES, limit: MAX_UPLOAD_BYTES }),
    async (req, res) => {
      const bytes = req.body;
      const extension = Buffer.isBuffer(bytes) ? sniffImageType(bytes) : null;
      if (!extension) return res.status(415).json({ error: MESSAGE });

      const folder = SECTION_FOLDERS[req.params.section];
      const name = `${crypto.randomBytes(8).toString('hex')}.${extension}`;
      let stored;
      if (blobToken) {
        // Vercel: no persistent disk, so the file goes to Vercel Blob and the full URL is stored.
        const { put } = await import('@vercel/blob');
        const blob = await put(`${folder}${name}`, bytes, {
          access: 'public',
          addRandomSuffix: false,
          contentType: CONTENT_TYPES[extension],
          token: blobToken,
        });
        stored = blob.url;
      } else {
        const directory = path.resolve(publicDir, folder);
        await fs.mkdir(directory, { recursive: true });
        await fs.writeFile(path.join(directory, name), bytes, { flag: 'wx' });
        stored = `${folder}${name}`;
      }

      console.info(JSON.stringify({ audit: 'image.upload', actor: req.user.id, section: req.params.section, bytes: bytes.length, at: new Date().toISOString() }));
      return res.status(201).json({ path: stored });
    },
    (error, req, res, next) => {
      if (error?.type === 'entity.too.large') return res.status(413).json({ error: MESSAGE });
      return next(error);
    },
  );

  return router;
}
