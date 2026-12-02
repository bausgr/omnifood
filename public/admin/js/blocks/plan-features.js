// The feature list under the pricing plans.
import { initEditor } from '../editor.js';
import { esc } from '../ui.js';

initEditor({
  endpoint: 'plan-features',
  title: 'Plan features',
  description: 'What every plan includes, each with an icon. Icon names come from ionic.io/ionicons, for example leaf-outline.',
  itemLabel: 'feature',
  fields: [
    { name: 'icon', label: 'Icon name', type: 'text', maxLength: 60, help: 'Lowercase letters, digits and dashes only.' },
    { name: 'title', label: 'Title', type: 'text', maxLength: 60 },
    { name: 'description', label: 'Description', type: 'textarea', maxLength: 200 },
  ],
  renderRow: (item) =>
    `<div class="flex items-center gap-3"><span class="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-xl text-brand-600"><ion-icon name="${esc(item.icon)}" aria-hidden="true"></ion-icon></span><div class="min-w-0"><p class="truncate text-sm font-medium text-slate-900">${esc(item.title)}</p><p class="line-clamp-2 text-sm text-slate-600">${esc(item.description)}</p></div></div>`,
});
