// Recipe cards.
import { initEditor } from '../editor.js';
import { esc } from '../ui.js';

initEditor({
  endpoint: 'recipes',
  title: 'Recipes',
  description: 'The meal cards in the "Meals" section: photo, nutrition numbers, rating and diet tags.',
  itemLabel: 'recipe',
  fields: [
    { name: 'title', label: 'Title', type: 'text', maxLength: 80 },
    { name: 'imageUrl', label: 'Photo', type: 'upload', section: 'recipes' },
    { name: 'calories', label: 'Calories', type: 'number', help: 'A whole number, 0 to 5000.' },
    { name: 'nutriscore', label: 'NutriScore', type: 'number', help: 'A whole number, 0 to 100.' },
    { name: 'rating', label: 'Rating', type: 'number', help: 'From 0 to 5 with one decimal, for example 4.8.' },
    { name: 'ratingCount', label: 'Number of ratings', type: 'number' },
    { name: 'dietTypeIds', label: 'Diet types', type: 'checkboxes', optionsFrom: 'diets', optionLabel: 'title', default: [] },
  ],
  renderRow: (item, { thumb }) =>
    `<div class="flex items-center gap-3">${thumb(item.imageUrl)}<div class="min-w-0"><p class="truncate text-sm font-medium text-slate-900">${esc(item.title)}</p><p class="text-sm text-slate-600">${esc(item.calories)} cal · NutriScore ${esc(item.nutriscore)} · ${esc(item.rating)} (${esc(item.ratingCount)})</p></div></div>`,
});
