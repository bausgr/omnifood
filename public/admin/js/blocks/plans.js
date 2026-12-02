// Pricing plans: name, monthly price, subtitle and the list of what is included.
import { initEditor } from '../editor.js';
import { esc } from '../ui.js';

initEditor({
  endpoint: 'plans',
  title: 'Pricing plans',
  description: 'The plans in the pricing section. Renaming a plan also changes the page styling it gets, so keep the original names unless you know the page handles the new one.',
  itemLabel: 'plan',
  fields: [
    { name: 'title', label: 'Plan name', type: 'text', maxLength: 40 },
    { name: 'price', label: 'Price per month', type: 'number', help: 'A number like 399 or 12.50.' },
    { name: 'subtitle', label: 'Subtitle', type: 'text', maxLength: 120 },
    {
      name: 'attributes',
      label: 'What is included',
      type: 'lines',
      maxLength: 120,
      help: 'Up to 10 lines. Put **two stars** around bold text. A blank line shows a cross icon, which lines the plans up (the Starter plan uses one).',
    },
  ],
  renderRow: (item) =>
    `<p class="text-sm font-medium text-slate-900">${esc(item.title)} <span class="font-normal text-slate-600">· ${esc(item.price)} per month</span></p><p class="text-sm text-slate-600">${esc(item.attributes.filter(Boolean).length)} included items</p>`,
});
