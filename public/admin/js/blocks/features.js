// "As featured in" logos.
import { initEditor } from '../editor.js';
import { esc } from '../ui.js';

initEditor({
  endpoint: 'features',
  title: 'Logos',
  description: 'The "As featured in" logos under the hero. The name is the logo\'s alternative text.',
  itemLabel: 'logo',
  fields: [
    { name: 'name', label: 'Name', type: 'text', maxLength: 80 },
    { name: 'logoUrl', label: 'Logo', type: 'upload', section: 'features' },
  ],
  renderRow: (item, { thumb }) =>
    `<div class="flex items-center gap-3">${thumb(item.logoUrl)}<span class="truncate text-sm font-medium text-slate-900">${esc(item.name)}</span></div>`,
});
