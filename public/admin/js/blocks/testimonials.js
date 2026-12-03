// Testimonials: a quote and the customer who said it. The customer's name and photo come from the
// Customers section.
import { initEditor } from '../editor.js';
import { esc } from '../ui.js';

initEditor({
  endpoint: 'testimonials',
  title: 'Testimonials',
  description:
    'Customer quotes in the testimonials section. Pick the customer who said it: their name and photo are edited under Customers. A hidden quote stays here but is not shown on the page. If every quote is hidden, the page shows its built-in testimonials again.',
  itemLabel: 'testimonial',
  fields: [
    { name: 'description', label: 'Quote', type: 'textarea', maxLength: 600 },
    {
      name: 'customerId',
      label: 'Customer',
      type: 'select',
      optionsFrom: 'customers',
      optionLabel: (customer) => `${customer.name} (${customer.email.endsWith('@example.invalid') ? 'added in the admin' : customer.email})`,
      placeholder: 'Choose a customer…',
      help: 'The name and photo of this person appear on the page next to the quote.',
    },
    { name: 'isShown', label: 'Show on the page', type: 'checkbox', default: true },
  ],
  renderRow: (item, { thumb }) =>
    `<div class="flex items-center gap-3">${thumb(item.avatarUrl)}<div class="min-w-0"><p class="truncate text-sm font-medium text-slate-900">${esc(item.customerName)}${item.isShown ? '' : ' <span class="ml-1.5 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600 ring-1 ring-inset ring-slate-500/20">Hidden</span>'}</p><p class="line-clamp-2 text-sm text-slate-600">${esc(item.description)}</p></div></div>`,
});
