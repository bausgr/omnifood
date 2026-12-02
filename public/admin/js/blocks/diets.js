// Diet types (the tags on recipes).
import { initEditor } from '../editor.js';
import { esc } from '../ui.js';

initEditor({
  endpoint: 'diets',
  title: 'Diet types',
  description: 'The tags a recipe can carry, such as Vegetarian. A diet that recipes still use cannot be deleted.',
  itemLabel: 'diet type',
  fields: [{ name: 'title', label: 'Title', type: 'text', maxLength: 40 }],
  renderRow: (item) => `<span class="text-sm font-medium text-slate-900">${esc(item.title)}</span>`,
});
