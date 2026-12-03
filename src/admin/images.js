// Image fields hold paths relative to public/. They are only accepted when they point at an
// existing image file inside public/img (and, when a form names its folders, inside its own
// section's folder), so the admin cannot store a path to anything else.
import fs from 'node:fs';
import path from 'node:path';
import { isSafeImagePath } from '../lib/blocks.js';
import { blobImagePath } from '../lib/image-url.js';

const IMAGE_EXTENSION = /\.(jpe?g|png|webp|svg|gif)$/i;

export function createImageChecker({ publicDir }) {
  const imgDir = path.resolve(publicDir, 'img');

  // `folders`: optional list of allowed folder prefixes such as ['img/logos/'].
  function isValid(value, folders) {
    // A picture uploaded to Vercel Blob: a full URL, checked by its shape and folder (no file to look at).
    const blobPath = blobImagePath(value);
    if (blobPath) return IMAGE_EXTENSION.test(blobPath) && (!folders || folders.some((folder) => blobPath.startsWith(folder)));
    if (typeof value !== 'string' || !isSafeImagePath(value)) return false;
    if (!value.startsWith('img/') || !IMAGE_EXTENSION.test(value)) return false;
    if (folders && !folders.some((folder) => value.startsWith(folder))) return false;
    const file = path.resolve(publicDir, value);
    if (!file.startsWith(imgDir + path.sep)) return false;
    try {
      if (!fs.statSync(file).isFile()) return false;
      // Windows ignores letter case; a Linux host does not. The path must match the real file name exactly.
      return path.relative(fs.realpathSync.native(imgDir), fs.realpathSync.native(file)) === path.relative(imgDir, file);
    } catch {
      return false;
    }
  }

  return { isValid };
}
