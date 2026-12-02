// Dashboard: one card per editable block, with how many items it holds.
import { API, apiFetch, requireSession } from './auth.js';
import { renderShell } from './layout.js';
import { BLOCKS } from './nav.js';
import { esc } from './ui.js';

renderShell();
await requireSession();

const list = document.getElementById('blockCards');

function renderCards(counts) {
  list.innerHTML = BLOCKS.map((block) => {
    const count = counts ? counts[block.countKey] : '–';
    return `<li>
      <a href="${esc(block.href)}" class="flex h-full flex-col rounded-xl border border-slate-200 bg-white p-5 hover:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500">
        <div class="flex items-center justify-between">
          <h3 class="text-sm font-medium text-slate-700">${esc(block.label)}</h3>
          <span class="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-50 text-lg text-brand-600"><ion-icon name="${esc(block.icon)}" aria-hidden="true"></ion-icon></span>
        </div>
        <p class="mt-3 text-3xl font-semibold tabular-nums tracking-tight text-slate-900">${esc(count)}</p>
        <p class="mt-1 text-xs text-slate-600">${esc(block.hint)}</p>
      </a>
    </li>`;
  }).join('');
}

renderCards(null);
try {
  const res = await apiFetch(`${API}/stats`);
  if (!res.ok) throw new Error('stats failed');
  renderCards((await res.json()).counts);
} catch {
  const error = document.getElementById('loadError');
  error.textContent = 'Could not load the item counts. Reload the page to try again.';
  error.classList.remove('hidden');
}
