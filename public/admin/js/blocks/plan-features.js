// The feature list under the pricing plans.
import { initEditor } from '../editor.js';
import { esc } from '../ui.js';

initEditor({
  endpoint: 'plan-features',
  title: 'Plan features',
  description: 'What every plan includes. The order here is the order on the page; the icons are fixed on the page by position.',
  itemLabel: 'feature',
  fields: [
    { name: 'title', label: 'Title', type: 'text', maxLength: 60 },
    { name: 'description', label: 'Description', type: 'textarea', maxLength: 200 },
  ],
  renderRow: (item) =>
    `<div class="min-w-0"><p class="truncate text-sm font-medium text-slate-900">${esc(item.title)}</p><p class="line-clamp-2 text-sm text-slate-600">${esc(item.description)}</p></div>`,
});
