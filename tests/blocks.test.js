import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { blockHasData, renderBlocks } from '../src/lib/blocks.js';
import { contentFromSeed } from './helpers.js';

const html = readFileSync(new URL('../src/page/index.html', import.meta.url), 'utf8');
const BLOCKS = ['features', 'steps', 'diets', 'meals', 'testimonials', 'gallery', 'plans', 'plan-features'];

// Same markup, ignoring whitespace, comments, alt texts (they change on purpose),
// the leading "/" of image paths, and quote entities.
function normalize(markup) {
  return markup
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
}

function backupOf(name) {
  const match = html.match(new RegExp(String.raw`<!-- db:${name} -->([\s\S]*?)<!-- /db:${name} -->`));
  expect(match, `markers for ${name}`).toBeTruthy();
  return match[1];
}

describe('renderBlocks', () => {
  it.each(BLOCKS)('renders the seed content exactly like the current page markup: %s', (name) => {
    expect(normalize(renderBlocks[name](contentFromSeed()))).toBe(normalize(backupOf(name)));
  });

  it('escapes database text everywhere', () => {
    const content = contentFromSeed();
    content.recipes[0].title = '<script>alert(1)</script> & "x"';
    content.testimonials[0].customerName = "O'Brien <b>";
    content.features[0].name = '"><img src=x onerror=alert(1)>';
    const out = [renderBlocks.meals(content), renderBlocks.testimonials(content), renderBlocks.features(content)].join('');
    expect(out).not.toContain('<script');
    expect(out).not.toContain('<b>');
    expect(out).not.toContain('<img src=x');
    expect(out).toContain('&lt;script&gt;alert(1)&lt;/script&gt; &amp; &quot;x&quot;');
    expect(out).toContain('O&#39;Brien &lt;b&gt;');
  });

  it('turns **bold** into <strong> after escaping', () => {
    const content = contentFromSeed();
    content.plans[0].attributes = ['**2 meals** per day', '<b>**x**'];
    const out = renderBlocks.plans(content);
    expect(out).toContain('<strong>2 meals</strong> per day');
    expect(out).toContain('&lt;b&gt;<strong>x</strong>');
    expect(out).not.toContain('<b>');
  });

  it('formats prices: whole numbers without cents, others with two decimals', () => {
    const content = contentFromSeed();
    content.plans[0].price = '399.5';
    content.plans[1].price = '649.00';
    const out = renderBlocks.plans(content);
    expect(out).toContain('<span>$</span>399.50');
    expect(out).toContain('<span>$</span>649<');
  });

  it('renders an empty attribute as the spacer item and a missing subtitle as no line', () => {
    const content = contentFromSeed();
    content.plans[0].subtitle = null;
    const out = renderBlocks.plans({ ...content, plans: [content.plans[0]] });
    expect(out).toContain('name="close-outline"></ion-icon></li>');
    expect(out).not.toContain('plan-text');
  });

  it('copes with a testimonial without a photo and a recipe without diets', () => {
    const content = contentFromSeed();
    content.testimonials[0].avatarUrl = null;
    content.recipes[0].dietTitles = [];
    expect(renderBlocks.testimonials(content).split('<figure')[1]).not.toContain('<img');
    expect(renderBlocks.meals(content)).toContain('<div class="meal-tags"></div>');
  });

  it('gives every diet tag a class from its title', () => {
    const content = contentFromSeed();
    content.recipes[0].dietTitles = ['Low FODMAP', 'Keto'];
    const out = renderBlocks.meals(content);
    expect(out).toContain('tag tag--low-fodmap');
    expect(out).toContain('tag tag--keto');
  });
});

describe('unsafe image paths and icon names', () => {
  const BAD_PATHS = [
    '/evil.com/x.png', // becomes //evil.com/x.png (protocol-relative)
    '\\evil.com/x.png',
    '//evil.com/x.png',
    '../secret.png',
    'img/../secret.png',
    'javascript:alert(1)',
    'img/a b.png',
    'img/"onerror="x.png',
    '',
    null,
    undefined,
  ];
  const FIELDS = [
    ['features', (c, v) => (c.features[0].logoUrl = v)],
    ['steps', (c, v) => (c.steps[0].imageUrl = v)],
    ['meals', (c, v) => (c.recipes[0].imageUrl = v)],
    ['gallery', (c, v) => (c.gallery[0].imageUrl = v)],
  ];

  it.each(BAD_PATHS.flatMap((path) => FIELDS.map(([name, set]) => [name, path, set])))(
    'refuses to render the %s block with the image path %j',
    (name, path, set) => {
      const content = contentFromSeed();
      set(content, path);
      expect(() => renderBlocks[name](content)).toThrow(/image path/i);
    },
  );

  it.each(BAD_PATHS)('leaves out a testimonial photo with the path %j instead of failing', (path) => {
    const content = contentFromSeed();
    content.testimonials[0].avatarUrl = path;
    const out = renderBlocks.testimonials(content);
    expect(out.split('<figure')[1]).not.toContain('<img');
    expect(out.match(/<img/g)).toHaveLength(3);
  });

  it('accepts ordinary relative paths', () => {
    const content = contentFromSeed();
    content.gallery[0].imageUrl = 'img/gallery/gallery_1-final.v2.jpg';
    expect(renderBlocks.gallery(content)).toContain('src="/img/gallery/gallery_1-final.v2.jpg"');
  });

  it('gives plan features fixed icons by position, and a neutral one after the fourth', () => {
    const content = contentFromSeed();
    content.planFeatures.push({ title: 'Fifth', description: 'Extra' });
    const names = [...renderBlocks['plan-features'](content).matchAll(/name="([^"]+)"/g)].map((m) => m[1]);
    expect(names).toEqual(['infinite-outline', 'nutrition-outline', 'leaf-outline', 'pause-outline', 'checkmark-outline']);
  });
});

describe('blockHasData', () => {
  it('is true for every block with the seed content', () => {
    for (const name of BLOCKS) expect(blockHasData(name, contentFromSeed())).toBe(true);
  });

  it('is false when the source list is empty', () => {
    const content = { ...contentFromSeed(), recipes: [], planFeatures: [] };
    expect(blockHasData('meals', content)).toBe(false);
    expect(blockHasData('plan-features', content)).toBe(false);
    expect(blockHasData('plans', content)).toBe(true);
  });
});
