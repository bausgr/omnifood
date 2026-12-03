import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect } from 'vitest';
import { createImageChecker } from '../src/admin/images.js';
import { isSafeImagePath } from '../src/lib/blocks.js';

const publicDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const images = createImageChecker({ publicDir });

describe('createImageChecker.isValid', () => {
  it('accepts image files that exist under img/', () => {
    expect(images.isValid('img/logos/forbes.png')).toBe(true);
    expect(images.isValid('img/app/app-screen-1.png')).toBe(true);
  });

  it('refuses a path whose upper/lower case differs from the file (it would break on a Linux host)', () => {
    expect(images.isValid('img/Logos/forbes.png')).toBe(false);
    expect(images.isValid('img/logos/Forbes.png')).toBe(false);
  });

  // Review Focus 1: an image field must never point at something that is not a public image.
  it('refuses paths that leave img/, hit non-image files or do not exist', () => {
    const bad = [
      '../.env',
      '../package.json',
      'index.html',
      'img/../../package.json',
      'img/../index.html',
      '/img/logos/forbes.png',
      'img//logos/forbes.png',
      'img/logos/missing.png',
      'img/logos/forbes.png\0',
      'img/logos',
      'img/logos/',
      'css/style.css',
      'js/script.js',
      'img/logos/for bes.png',
      'img\\logos\\forbes.png',
      'https://example.com/x.png',
      '',
      null,
      undefined,
      42,
    ];
    for (const value of bad) expect(images.isValid(value), String(value)).toBe(false);
  });

  it('refuses a real file whose extension is not an image', () => {
    expect(images.isValid('img/logos/forbes.png.txt')).toBe(false);
  });
});

describe('createImageChecker.isValid with folders', () => {
  it('only accepts a picture inside one of the section folders', () => {
    expect(images.isValid('img/logos/forbes.png', ['img/logos/'])).toBe(true);
    expect(images.isValid('img/logos/forbes.png', ['img/gallery/'])).toBe(false);
    expect(images.isValid('img/customers/dave.jpg', ['img/users/', 'img/customers/'])).toBe(true);
    expect(images.isValid('img/hero.png', ['img/logos/'])).toBe(false);
  });

  it('does not let a prefix trick through', () => {
    expect(images.isValid('img/logos-extra/x.png', ['img/logos/'])).toBe(false);
  });
});

describe('isSafeImagePath (shared with the page renderer)', () => {
  it('is the renderer rule: plain relative paths only', () => {
    expect(isSafeImagePath('img/a-b_c.d/e.png')).toBe(true);
    expect(isSafeImagePath('../x.png')).toBe(false);
    expect(isSafeImagePath('/x.png')).toBe(false);
    expect(isSafeImagePath('a//b.png')).toBe(false);
  });
});
