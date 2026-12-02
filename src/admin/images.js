// Image fields hold paths relative to public/. They are only accepted when they point at an
// existing image file inside public/img, so the admin cannot store a path to anything else.
import fs from 'node:fs';
import path from 'node:path';
import { isSafeImagePath } from '../lib/blocks.js';

const IMAGE_EXTENSION = /\.(jpe?g|png|webp|svg|gif)$/i;

export function createImageChecker({ publicDir }) {
  const imgDir = path.resolve(publicDir, 'img');

  function isValid(value) {
    if (typeof value !== 'string' || !isSafeImagePath(value)) return false;
    if (!value.startsWith('img/') || !IMAGE_EXTENSION.test(value)) return false;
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

  // All image files under public/img as 'img/...' paths, for the picker in the admin pages.
  function list() {
    const found = [];
    const walk = (dir) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (IMAGE_EXTENSION.test(entry.name)) found.push(path.relative(publicDir, full).split(path.sep).join('/'));
      }
    };
    walk(imgDir);
    return found.filter(isValid).sort();
  }

  return { isValid, list };
}
