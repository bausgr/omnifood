// The customer photo gallery.
import { initEditor } from '../editor.js';
import { esc } from '../ui.js';

initEditor({
  endpoint: 'gallery',
  title: 'Gallery',
  description: 'The customer photos in the testimonials section, in the order shown.',
  itemLabel: 'photo',
  fields: [{ name: 'imageUrl', label: 'Photo', type: 'upload', section: 'gallery' }],
  renderRow: (item, { thumb }) =>
    `<div class="flex items-center gap-3">${thumb(item.imageUrl)}<span class="truncate text-sm text-slate-700">${esc(item.imageUrl.replace(/^img\//, ''))}</span></div>`,
});
