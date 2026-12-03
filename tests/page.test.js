import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../src/page/index.html', import.meta.url), 'utf8');

const ids = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
const headerNav = html.slice(html.indexOf('<nav class="main-nav"'), html.indexOf('</nav>'));
const hero = html.slice(html.indexOf('<section class="section-hero"'), html.indexOf('</section>'));
const pricing = html.slice(html.indexOf('<section class="section-pricing"'));

describe('section links', () => {
  it('has ids on the linked sections', () => {
    for (const id of ['how', 'meals', 'testimonials', 'pricing', 'cta']) {
      expect(ids.has(id), `missing id="${id}"`).toBe(true);
    }
  });

  it('header nav links go to the sections in order', () => {
    const hrefs = [...headerNav.matchAll(/class="main-nav-link[^"]*" href="([^"]*)"/g)].map((m) => m[1]);
    expect(hrefs).toEqual(['#how', '#meals', '#testimonials', '#pricing', '#cta']);
  });

  it('hero buttons go to sign-up and how it works', () => {
    expect(hero).toMatch(/href="#cta"[^>]*>\s*Start eating well/);
    expect(hero).toMatch(/href="#how"[^>]*>\s*Learn more/);
  });

  it('pricing buttons go to sign-up', () => {
    const buttons = [...pricing.matchAll(/<a href="([^"]*)" class="btn btn--full">Start eating well/g)].map((m) => m[1]);
    expect(buttons).toEqual(['#cta', '#cta']);
  });

  it('header logo links to the top', () => {
    expect(html).toMatch(/<a href="#"[^>]*>\s*<img class="logo"/);
  });

  it('every in-page link points to an existing id', () => {
    const targets = [...html.matchAll(/href="#([^"]+)"/g)].map((m) => m[1]);
    expect(targets.length).toBeGreaterThan(0);
    for (const target of targets) expect(ids.has(target), `#${target} has no target`).toBe(true);
  });
});

describe('mobile nav and scripts', () => {
  it('has an accessible mobile nav button that controls the nav', () => {
    const button = html.match(/<button[^>]*class="btn-mobile-nav"[^>]*>/)?.[0];
    expect(button, 'mobile nav button missing').toBeTruthy();
    expect(button).toMatch(/aria-label="[^"]+"/);
    expect(button).toContain('aria-expanded="false"');
    const controls = button.match(/aria-controls="([^"]+)"/)?.[1];
    expect(controls).toBeTruthy();
    expect(html).toMatch(new RegExp(`<nav class="main-nav" id="${controls}"`));
  });

  it('loads queries.css after style.css', () => {
    const style = html.indexOf('href="css/style.css"');
    const queries = html.indexOf('href="css/queries.css"');
    expect(style).toBeGreaterThan(-1);
    expect(queries).toBeGreaterThan(style);
  });

  it('loads js/script.js with defer', () => {
    expect(html).toMatch(/<script defer src="js\/script.js"><\/script>/);
  });

  it('has no inline scripts or inline event handlers (CSP)', () => {
    const scripts = [...html.matchAll(/<script\b([^>]*)>/g)].map((m) => m[1]);
    for (const attrs of scripts) expect(attrs, 'inline <script>').toMatch(/\ssrc=/);
    expect(html).not.toMatch(/\son[a-z]+="/i);
  });
});

describe('head', () => {
  it('links the favicon', () => {
    expect(html).toContain('<link rel="icon" type="image/png" href="img/favicon.png" />');
  });
});

describe('sign-up form', () => {
  const form = html.slice(html.indexOf('<form class="cta-form"'), html.indexOf('</form>') + 7);

  it.each([
    ['fullName', 'name'],
    ['email', 'email'],
  ])('input %s has name and autocomplete', (name, autocomplete) => {
    const input = form.match(new RegExp(`<input[^>]*name="${name}"[^>]*>`))?.[0];
    expect(input, `input ${name} missing`).toBeTruthy();
    expect(input).toContain(`autocomplete="${autocomplete}"`);
  });

  it('select is named heardFrom', () => {
    expect(form).toMatch(/<select[^>]*name="heardFrom"/);
  });

  it('has a hidden honeypot field', () => {
    const wrapper = form.match(/<div[^>]*class="form-honeypot"[^>]*>[\s\S]*?<\/div>/)?.[0];
    expect(wrapper, 'honeypot wrapper missing').toBeTruthy();
    expect(wrapper).toContain('aria-hidden="true"');
    const input = wrapper.match(/<input[^>]*name="hp_check"[^>]*>/)?.[0];
    expect(input).toBeTruthy();
    expect(input).toContain('tabindex="-1"');
    expect(input).toContain('autocomplete="off"');
    // No autofill-friendly names such as company/organization/website
    expect(wrapper).not.toMatch(/company|organi[sz]ation|website/i);
  });

  it('has a polite live region for status messages', () => {
    expect(html).toMatch(/<p[^>]*class="form-status"[^>]*aria-live="polite"/);
  });

  it.each(['fullName', 'email', 'heardFrom'])('links a field error element for %s via aria-describedby', (name) => {
    const field = form.match(new RegExp(`<(input|select)[^>]*name="${name}"[^>]*>`))?.[0];
    const describedBy = field?.match(/aria-describedby="([^"]+)"/)?.[1];
    expect(describedBy, `${name} has no aria-describedby`).toBeTruthy();
    expect(form).toMatch(new RegExp(`id="${describedBy}"[^>]*data-field-error="${name}"|data-field-error="${name}"[^>]*id="${describedBy}"`));
  });

  it('has a noscript note, the privacy line and a submit button', () => {
    expect(html).toMatch(/<noscript>[\s\S]*JavaScript[\s\S]*<\/noscript>/);
    expect(html).toContain('We only use your email to confirm your registration.');
    expect(form).toMatch(/<button[^>]*type="submit"/);
  });
});
