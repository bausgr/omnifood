// Customers: the people shown in testimonials. Only the name and the photo can be changed here;
// customers are never deleted from this page.
import { initEditor } from '../editor.js';
import { esc } from '../ui.js';

initEditor({
  endpoint: 'customers',
  title: 'Customers',
  description:
    'People who can be chosen in a testimonial: website sign-ups and customers added here. You can change a name and a photo. Email addresses, sign-up details and passwords are never shown or changed here. Changing a name or photo updates every testimonial that uses this customer.',
  itemLabel: 'customer',
  reorderable: false,
  deletable: false,
  emptyNote: 'No customers yet.',
  fields: [
    { name: 'name', label: 'Name', type: 'text', maxLength: 80 },
    { name: 'avatarUrl', label: 'Photo', type: 'upload', section: 'users', required: false },
  ],
  renderRow: (item, { thumb }) =>
    `<div class="flex items-center gap-3">${thumb(item.avatarUrl)}<div class="min-w-0"><p class="truncate text-sm font-medium text-slate-900">${esc(item.name)}</p><p class="truncate text-sm text-slate-600">${esc(item.email.endsWith('@example.invalid') ? 'Added in the admin' : item.email)}</p></div></div>`,
});
