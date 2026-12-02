// Small shared UI helpers for the admin pages.

// Escape text before putting it into innerHTML. Use it for every value that comes from the API.
export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

// Short message in the page's #toast live region.
export function toast(message, kind = 'success') {
  const el = document.getElementById('toast');
  el.className = `fixed bottom-4 right-4 z-[70] rounded-lg px-4 py-3 text-sm shadow-lg ${
    kind === 'error' ? 'bg-rose-700 text-white' : 'bg-slate-900 text-white'
  }`;
  el.textContent = message;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => el.classList.add('hidden'), 4000);
}

// Reads an API error body as { error, fields }.
export async function readError(res) {
  const body = await res.json().catch(() => ({}));
  return { error: body.error || `Request failed (${res.status}).`, fields: body.fields || {} };
}

// Shows the per-field messages of a 400 response: input `name` gets its message in
// [data-field-error="name"] and aria-invalid; the first bad input gets the focus.
export function showFieldErrors(form, fields = {}) {
  form.querySelectorAll('[data-field-error]').forEach((el) => {
    el.textContent = '';
    el.classList.add('hidden');
  });
  form.querySelectorAll('[aria-invalid]').forEach((el) => el.removeAttribute('aria-invalid'));
  let first = null;
  for (const [name, message] of Object.entries(fields)) {
    const named = form.elements[name];
    // A group of checkboxes: the first one. A list of text lines (no input named like the field): the first line.
    const input = (named?.tagName ? named : named?.[0]) ?? form.querySelector(`[data-lines="${name}"] input`);
    const error = form.querySelector(`[data-field-error="${name}"]`);
    if (!input || !error || !message) continue;
    input.setAttribute('aria-invalid', 'true');
    error.textContent = message;
    error.classList.remove('hidden');
    first ??= input;
  }
  first?.focus();
}

// Accessible confirm dialog. Resolves true when the user confirms.
export function confirmDialog({ title, message, confirmLabel = 'Delete' }) {
  return new Promise((resolve) => {
    const dialog = document.createElement('dialog');
    dialog.className = 'w-full max-w-sm rounded-xl p-0 shadow-xl backdrop:bg-slate-900/50';
    dialog.setAttribute('aria-labelledby', 'confirmTitle');
    dialog.innerHTML = `
      <form method="dialog" class="p-6">
        <h2 id="confirmTitle" class="text-base font-semibold text-slate-900">${esc(title)}</h2>
        <p class="mt-2 text-sm text-slate-600">${esc(message)}</p>
        <div class="mt-6 flex justify-end gap-2">
          <button value="cancel" class="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">Cancel</button>
          <button value="confirm" class="rounded-lg bg-rose-700 px-3.5 py-2 text-sm font-medium text-white hover:bg-rose-800">${esc(confirmLabel)}</button>
        </div>
      </form>`;
    document.body.append(dialog);
    dialog.addEventListener('close', () => {
      resolve(dialog.returnValue === 'confirm');
      dialog.remove();
    });
    dialog.showModal();
  });
}
