import { describe, it, expect } from 'vitest';
import { renderWelcomeEmail } from '../src/emails/welcome.js';
import { escapeHtml } from '../src/lib/escape.js';

const confirmUrl = 'http://localhost:3000/?confirm=abc.def';

describe('escapeHtml', () => {
  it('escapes the five HTML-special characters', () => {
    expect(escapeHtml(`<a href="x" title='y'>&</a>`)).toBe('&lt;a href=&quot;x&quot; title=&#39;y&#39;&gt;&amp;&lt;/a&gt;');
  });
});

describe('welcome email', () => {
  it('has the exact subject', () => {
    expect(renderWelcomeEmail({ firstName: 'Ana', confirmUrl }).subject).toBe(
      'Welcome to Omnifood - please confirm your registration',
    );
  });

  it('greets by first name', () => {
    expect(renderWelcomeEmail({ firstName: 'Ana', confirmUrl }).html).toContain('Hi Ana,');
  });

  it('contains the confirm link as a button and as visible text', () => {
    const { html } = renderWelcomeEmail({ firstName: 'Ana', confirmUrl });
    expect(html.split(confirmUrl).length - 1).toBe(2);
    expect(html).toContain(`href="${confirmUrl}"`);
    expect(html).toContain('Confirm my registration');
  });

  it('mentions the 48-hour expiry and uses the brand colour', () => {
    const { html } = renderWelcomeEmail({ firstName: 'Ana', confirmUrl });
    expect(html).toContain('48 hours');
    expect(html).toContain('#e67e22');
  });

  it('escapes HTML in the name', () => {
    const { html } = renderWelcomeEmail({ firstName: '<b>Eve</b>', confirmUrl });
    expect(html).toContain('&lt;b&gt;Eve&lt;/b&gt;');
    expect(html).not.toContain('<b>Eve</b>');
  });

  it('escapes & in the URL attribute', () => {
    const { html } = renderWelcomeEmail({ firstName: 'Ana', confirmUrl: 'http://x.test/?a=1&confirm=t' });
    expect(html).toContain('href="http://x.test/?a=1&amp;confirm=t"');
  });
});
