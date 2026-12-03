// "How it works" steps.
import { initEditor } from '../editor.js';
import { esc } from '../ui.js';

initEditor({
  endpoint: 'steps',
  title: 'How it works',
  description: 'The steps with an app screen next to each one.',
  itemLabel: 'step',
  fields: [
    { name: 'title', label: 'Title', type: 'text', maxLength: 80 },
    { name: 'description', label: 'Description', type: 'textarea', maxLength: 500 },
    { name: 'imageUrl', label: 'App screen', type: 'upload', section: 'steps' },
  ],
  renderRow: (item, { thumb }) =>
    `<div class="flex items-center gap-3">${thumb(item.imageUrl)}<div class="min-w-0"><p class="truncate text-sm font-medium text-slate-900">${esc(item.title)}</p><p class="line-clamp-2 text-sm text-slate-600">${esc(item.description)}</p></div></div>`,
});
