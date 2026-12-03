import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { createPageRenderer } from '../src/lib/render-page.js';
import { contentFromSeed } from './helpers.js';

const html = readFileSync(new URL('../src/page/index.html', import.meta.url), 'utf8');
const sourceOf = (content) => ({ load: vi.fn(async () => content) });

describe('createPageRenderer', () => {
  it('shows database values instead of the backup text', async () => {
    const content = contentFromSeed();
    content.recipes[0].title = 'Moussaka Deluxe';
    content.plans[0].price = '420';
    const out = await createPageRenderer({ html, content: sourceOf(content) }).render();
    expect(out).toContain('Moussaka Deluxe');
    expect(out).not.toContain('Japanese Gyozas');
    expect(out).toContain('<span>$</span>420');
    expect(out).not.toContain('<span>$</span>399');
  });

  it('keeps everything that is not database-driven', async () => {
    const out = await createPageRenderer({ html, content: sourceOf(contentFromSeed()) }).render();
    expect(out).toContain('A healthy meal delivered to your door, every single day');
    expect(out).toContain('Get your first meal for free!');
    expect(out).toContain('623 Harrison St., 2nd Floor, San Francisco, CA 94107');
    expect(out).toContain('action="/api/signup"');
  });

  it('keeps the backup of a block whose table is empty and renders the others from the database', async () => {
    const content = contentFromSeed();
    content.gallery = [];
    content.recipes[0].title = 'Moussaka Deluxe';
    const out = await createPageRenderer({ html, content: sourceOf(content) }).render();
    expect(out.match(/class="gallery-item"/g)).toHaveLength(12);
    expect(out).toContain('Moussaka Deluxe');
  });

  it('serves the page unchanged, and logs only the error name, when the database fails', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const failing = { load: vi.fn(async () => Promise.reject(Object.assign(new Error('password for user@example.com rejected'), { name: 'PrismaClientInitializationError' }))) };
    const out = await createPageRenderer({ html, content: failing }).render();
    expect(out).toBe(html);
    const logged = JSON.stringify(spy.mock.calls);
    expect(logged).toContain('Page content failed');
    expect(logged).toContain('PrismaClientInitializationError');
    expect(logged).not.toContain('user@example.com');
    spy.mockRestore();
  });

  it('does not interpret $ patterns in database text', async () => {
    const content = contentFromSeed();
    content.recipes[0].title = "Cost $& $1 $' $`";
    const out = await createPageRenderer({ html, content: sourceOf(content) }).render();
    expect(out).toContain('Cost $&amp; $1 $&#39; $`');
  });

  it('renders the same page as the backup when the database holds the seed content', async () => {
    const out = await createPageRenderer({ html, content: sourceOf(contentFromSeed()) }).render();
    const squash = (text) =>
      text
        .replace(/<!--[\s\S]*?-->/g, '')
        .replace(/\salt="[^"]*"/g, '')
        .replace(/src="\/img\//g, 'src="img/')
        .replace(/&#39;/g, "'")
        .replace(/&quot;/g, '"')
        .replace(/\s+/g, ' ')
        .replace(/>\s+/g, '>')
        .replace(/\s+</g, '<')
        .replace(/\s+>/g, '>')
        .trim();
    expect(squash(out)).toBe(squash(html));
  });

  it('keeps the backup of a block that cannot be rendered, and still renders the others', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const content = contentFromSeed();
    content.recipes = [{ title: 'Broken row' }]; // no dietTitles: the meals block throws
    content.plans[0].price = '420';
    const out = await createPageRenderer({ html, content: sourceOf(content) }).render();
    expect(out).toContain('Japanese Gyozas');
    expect(out).not.toContain('Broken row');
    expect(out).toContain('<span>$</span>420');
    expect(JSON.stringify(spy.mock.calls)).toContain('meals');
    spy.mockRestore();
  });

  it('keeps the backup of a block with an unsafe image path, and logs which block', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const content = contentFromSeed();
    content.gallery[3].imageUrl = '/evil.com/x.png';
    content.recipes[0].title = 'Moussaka Deluxe';
    const out = await createPageRenderer({ html, content: sourceOf(content) }).render();
    expect(out).not.toContain('evil.com');
    expect(out.match(/class="gallery-item"/g)).toHaveLength(12);
    expect(out).toContain('Moussaka Deluxe');
    expect(JSON.stringify(spy.mock.calls)).toContain('gallery');
    spy.mockRestore();
  });

  it('loads the content once per render', async () => {
    const source = sourceOf(contentFromSeed());
    await createPageRenderer({ html, content: source }).render();
    expect(source.load).toHaveBeenCalledTimes(1);
  });
});
