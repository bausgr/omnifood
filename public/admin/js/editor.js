// A list + dialog editor for one content block, driven by a small config:
//   initEditor({ endpoint, title, description, itemLabel, fields, renderRow })
// `endpoint` is the block's API path (for example 'features'); `fields` describe the form;
// `renderRow(item, { thumb })` returns the HTML of one list row (escape every API value with esc()).
import { API, apiFetch, requireSession } from './auth.js';
import { renderShell } from './layout.js';
import { confirmDialog, esc, readError, showFieldErrors, toast } from './ui.js';
import { ACCEPTED_PICTURES, imageSrc, pictureProblem, uploadPicture } from './upload.js';

const INPUT = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100 aria-[invalid=true]:border-rose-700';
const BUTTON = 'inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-brand-500 disabled:cursor-not-allowed disabled:opacity-50';

// What to call an item in button labels and the delete question.
const labelOf = (item) => item.name ?? item.title ?? item.customerName;

export const thumb = (path) =>
  path ? `<img src="${esc(imageSrc(path))}" alt="" class="h-12 w-16 shrink-0 rounded border border-slate-200 bg-slate-50 object-contain" />` : '';

// Field types: how each one is drawn in the form, read from it and filled into it.
// `ctx.options` holds the choices of 'checkboxes' and 'select' fields.
const FIELD_TYPES = {
  text: {
    draw: (f, id) => `<input id="${id}" name="${f.name}" type="text" autocomplete="off" class="${INPUT}" ${describedBy(f)} ${f.maxLength ? `maxlength="${f.maxLength}"` : ''} />`,
    read: (form, f) => form.elements[f.name].value,
    write: (form, f, value) => (form.elements[f.name].value = value ?? ''),
  },
  textarea: {
    draw: (f, id) => `<textarea id="${id}" name="${f.name}" rows="4" class="${INPUT}" ${describedBy(f)} ${f.maxLength ? `maxlength="${f.maxLength}"` : ''}></textarea>`,
    read: (form, f) => form.elements[f.name].value,
    write: (form, f, value) => (form.elements[f.name].value = value ?? ''),
  },
  number: {
    // Plain text input: the server explains what is wrong with "abc" or "4.55".
    draw: (f, id) => `<input id="${id}" name="${f.name}" type="text" inputmode="decimal" autocomplete="off" class="${INPUT}" ${describedBy(f)} />`,
    read: (form, f) => form.elements[f.name].value,
    write: (form, f, value) => (form.elements[f.name].value = value ?? ''),
  },
  checkbox: {
    draw: (f, id) => `<input id="${id}" name="${f.name}" type="checkbox" class="h-4 w-4 rounded border-slate-300 accent-brand-600" />`,
    read: (form, f) => form.elements[f.name].checked,
    write: (form, f, value) => (form.elements[f.name].checked = Boolean(value)),
  },
  // A group of checkboxes whose options come from another block (ctx.options[name] = [{ id, ...}]).
  checkboxes: {
    draw: (f, id, ctx) => `<div role="group" aria-labelledby="${id}-label" ${describedBy(f)} class="flex flex-wrap gap-x-5 gap-y-2">
        ${(ctx.options[f.name] ?? [])
          .map(
            (option) => `<label class="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" name="${f.name}" value="${option.id}" class="h-4 w-4 rounded border-slate-300 accent-brand-600" />${esc(option[f.optionLabel])}</label>`,
          )
          .join('')}
      </div>`,
    read: (form, f) => [...form.querySelectorAll(`input[name="${f.name}"]:checked`)].map((input) => Number(input.value)),
    write: (form, f, value) =>
      form.querySelectorAll(`input[name="${f.name}"]`).forEach((input) => {
        input.checked = (value ?? []).includes(Number(input.value));
      }),
  },
  // A list of text lines the editor can add to and remove from (blank lines are allowed).
  lines: {
    draw: (f, id) => `<div role="group" aria-labelledby="${id}-label" ${describedBy(f)} data-lines="${f.name}" class="space-y-2"></div>
      <button type="button" data-lines-add="${f.name}" class="${BUTTON} mt-2"><ion-icon name="add-outline" aria-hidden="true"></ion-icon>Add line</button>`,
    read: (form, f) => [...form.querySelectorAll(`[data-lines="${f.name}"] input`)].map((input) => input.value),
    write: (form, f, value) => {
      const box = form.querySelector(`[data-lines="${f.name}"]`);
      box.replaceChildren();
      for (const line of value?.length ? value : ['']) addLine(box, f, line);
    },
  },
  // One of a section's pictures. The file is uploaded when the form is saved (see uploadPending), into
  // the folder of field.section. Stored value: the picture's path, or '' when there is none.
  upload: {
    draw: (f, id) => `<input id="${id}" name="${f.name}" type="file" accept="${ACCEPTED_PICTURES}" class="${INPUT} file:mr-3 file:rounded-md file:border-0 file:bg-slate-100 file:px-3 file:py-1 file:text-sm file:font-medium file:text-slate-700" ${describedBy(f)} />
      <div class="mt-2 flex items-center gap-3">
        <img data-preview-for="${f.name}" src="" alt="Preview" class="hidden h-24 max-w-full rounded border border-slate-200 bg-slate-50 object-contain" />
        ${f.required === false ? `<button type="button" data-upload-clear="${f.name}" class="${BUTTON} hidden">Remove picture</button>` : ''}
      </div>`,
    read: (form, f) => uploadState(form, f.name).path,
    write: (form, f, value) => {
      setUpload(form, f.name, { path: value ?? '', file: null });
      form.elements[f.name].value = '';
    },
  },
  // A drop-down of the items of another block (ctx.options[name] = [{ id, ... }]); the value is the id.
  select: {
    draw: (f, id, ctx) => `<select id="${id}" name="${f.name}" class="${INPUT}" ${describedBy(f)}>
        <option value="">${esc(f.placeholder ?? 'Choose…')}</option>
        ${(ctx.options[f.name] ?? []).map((option) => `<option value="${option.id}">${esc(f.optionLabel(option))}</option>`).join('')}
      </select>`,
    read: (form, f) => (form.elements[f.name].value === '' ? '' : Number(form.elements[f.name].value)),
    write: (form, f, value) => {
      const select = form.elements[f.name];
      select.value = value == null ? '' : String(value);
      if (select.value !== (value == null ? '' : String(value))) select.value = '';
    },
  },
};

function describedBy(field) {
  return `aria-describedby="${field.name}-error"`;
}

// One row of a 'lines' field: a text input and a remove button (numbered for screen readers).
function addLine(box, field, value) {
  const row = document.createElement('div');
  row.className = 'flex items-center gap-2';
  row.innerHTML = `<input type="text" autocomplete="off" class="${INPUT}" ${field.maxLength ? `maxlength="${field.maxLength}"` : ''} />
    <button type="button" data-lines-remove class="${BUTTON} px-2"><ion-icon name="close-outline" aria-hidden="true"></ion-icon><span class="sr-only">Remove line</span></button>`;
  row.querySelector('input').value = value;
  box.append(row);
  renumberLines(box, field);
  return row;
}

function renumberLines(box, field) {
  box.querySelectorAll('input').forEach((input, index) => input.setAttribute('aria-label', `${field.label}, line ${index + 1}`));
}

// The state of one upload field: the stored path and, when a new file was chosen, the file itself.
function uploadState(form, name) {
  form.uploads ??= {};
  return (form.uploads[name] ??= { path: '', file: null, previewUrl: null });
}

function setUpload(form, name, { path, file }) {
  const state = uploadState(form, name);
  if (state.previewUrl) URL.revokeObjectURL(state.previewUrl);
  state.path = path;
  state.file = file;
  state.previewUrl = file ? URL.createObjectURL(file) : null;
  const preview = form.querySelector(`[data-preview-for="${name}"]`);
  const shown = state.previewUrl ?? (path ? imageSrc(path) : '');
  if (preview) {
    preview.classList.toggle('hidden', !shown);
    preview.src = shown;
  }
  form.querySelector(`[data-upload-clear="${name}"]`)?.classList.toggle('hidden', !shown);
}

export async function initEditor(config) {
  const { endpoint, title, description, itemLabel, fields, renderRow, reorderable = true, deletable = true, emptyNote: emptyText } = config;
  const url = `${API}/${endpoint}`;
  renderShell();
  await requireSession();

  const slot = document.getElementById('editor-slot');
  slot.innerHTML = `
    <div class="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 class="text-2xl font-semibold tracking-tight text-slate-900">${esc(title)}</h1>
        <p class="mt-1 text-sm text-slate-600">${esc(description)}</p>
      </div>
      <button type="button" id="addBtn" class="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-brand-700 focus:outline-none focus:ring-2 focus:ring-brand-500 focus:ring-offset-2">
        <ion-icon name="add-outline" aria-hidden="true" class="text-lg"></ion-icon>Add ${esc(itemLabel)}
      </button>
    </div>
    <p id="loadError" class="mb-4 hidden rounded-lg bg-rose-50 px-4 py-3 text-sm text-rose-700" role="alert"></p>
    <p id="emptyNote" class="hidden rounded-xl border border-dashed border-slate-300 bg-white px-4 py-8 text-center text-sm text-slate-600">
      ${esc(emptyText ?? 'Nothing here yet. While this list is empty the public page shows its built-in default list again.')}
    </p>
    <ul id="items" class="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white"></ul>`;

  const list = document.getElementById('items');
  const addBtn = document.getElementById('addBtn');
  const emptyNote = document.getElementById('emptyNote');
  let items = [];
  let editingId = null;
  let initial = {}; // the form's values when it opened: an edit sends only what changed
  const options = {}; // for 'checkboxes' fields: field name -> the items of the block it points at

  // ---- dialog ----
  const dialog = document.createElement('dialog');
  dialog.className = 'w-full max-w-lg rounded-xl p-0 shadow-xl backdrop:bg-slate-900/50';
  dialog.setAttribute('aria-labelledby', 'editTitle');
  document.body.append(dialog);

  function drawForm() {
    const ctx = { options };
    dialog.innerHTML = `
      <form id="editForm" novalidate class="p-6">
        <h2 id="editTitle" class="text-lg font-semibold text-slate-900"></h2>
        <p id="formError" class="mt-3 hidden rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700" role="alert"></p>
        <fieldset class="mt-4 space-y-4">
          ${fields
            .map((f) => {
              const id = `field-${f.name}`;
              const checkbox = f.type === 'checkbox';
              return `<div>
                ${
                  checkbox
                    ? `<label for="${id}" class="flex items-center gap-2 text-sm font-medium text-slate-700">${FIELD_TYPES.checkbox.draw(f, id)}${esc(f.label)}</label>`
                    : f.type === 'checkboxes' || f.type === 'lines'
                      ? `<span id="${id}-label" class="mb-1.5 block text-sm font-medium text-slate-700">${esc(f.label)}</span>${FIELD_TYPES[f.type].draw(f, id, ctx)}`
                      : `<label for="${id}" class="mb-1.5 block text-sm font-medium text-slate-700">${esc(f.label)}</label>${FIELD_TYPES[f.type].draw(f, id, ctx)}`
                }
                ${f.help ? `<p class="mt-1 text-xs text-slate-600">${esc(f.help)}</p>` : ''}
                <p id="${f.name}-error" data-field-error="${f.name}" class="mt-1.5 hidden text-sm text-rose-700"></p>
              </div>`;
            })
            .join('')}
        </fieldset>
        <div class="mt-6 flex justify-end gap-2">
          <button type="button" id="cancelBtn" class="${BUTTON}">Cancel</button>
          <button type="submit" id="saveBtn" class="rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700 focus:outline-none focus:ring-2 focus:ring-brand-500 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50">Save</button>
        </div>
      </form>`;
    const form = dialog.querySelector('form');
    form.addEventListener('submit', save);
    form.querySelector('#cancelBtn').addEventListener('click', () => dialog.close());
    form.addEventListener('click', (event) => {
      const add = event.target.closest('[data-lines-add]');
      const remove = event.target.closest('[data-lines-remove]');
      if (add) {
        const f = fields.find((field) => field.name === add.dataset.linesAdd);
        addLine(form.querySelector(`[data-lines="${f.name}"]`), f, '').querySelector('input').focus();
      } else if (remove) {
        const row = remove.closest('div');
        const box = row.parentElement;
        const f = fields.find((field) => field.name === box.dataset.lines);
        const next = row.nextElementSibling ?? row.previousElementSibling;
        row.remove();
        renumberLines(box, f);
        (next?.querySelector('input') ?? form.querySelector(`[data-lines-add="${f.name}"]`)).focus();
      }
    });
    for (const f of fields.filter((field) => field.type === 'upload')) {
      form.elements[f.name].addEventListener('change', (event) => {
        const file = event.target.files[0];
        showFieldErrors(form, {});
        if (!file) {
          setUpload(form, f.name, { path: uploadState(form, f.name).path, file: null }); // the browser's file dialog was cancelled
          return;
        }
        const problem = pictureProblem(file);
        if (problem) {
          event.target.value = '';
          showFieldErrors(form, { [f.name]: problem });
          return;
        }
        setUpload(form, f.name, { path: uploadState(form, f.name).path, file });
      });
      form.querySelector(`[data-upload-clear="${f.name}"]`)?.addEventListener('click', () => {
        setUpload(form, f.name, { path: '', file: null });
        form.elements[f.name].value = '';
        form.elements[f.name].focus();
      });
    }
    return form;
  }

  function openForm(item) {
    editingId = item?.id ?? null;
    const form = drawForm();
    form.querySelector('#editTitle').textContent = item ? `Edit ${itemLabel}` : `Add ${itemLabel}`;
    for (const f of fields) FIELD_TYPES[f.type].write(form, f, item ? item[f.name] : f.default);
    initial = Object.fromEntries(fields.map((f) => [f.name, JSON.stringify(FIELD_TYPES[f.type].read(form, f))]));
    dialog.showModal();
  }

  // Sends the chosen picture of every upload field to the server, which answers with the path to store.
  // false = one failed (its message is shown under the field and nothing is saved).
  async function uploadPending(form) {
    for (const f of fields.filter((field) => field.type === 'upload')) {
      const state = uploadState(form, f.name);
      if (!state.file) continue;
      const result = await uploadPicture(f.section, state.file);
      if (result.error) {
        showFieldErrors(form, { [f.name]: result.error });
        form.querySelector('#saveBtn').disabled = false;
        return false;
      }
      state.path = result.path; // the file is stored now; saving again never uploads twice
      state.file = null;
    }
    return true;
  }

  async function save(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const saveBtn = form.querySelector('#saveBtn');
    const formError = form.querySelector('#formError');
    formError.classList.add('hidden');
    saveBtn.disabled = true;
    try {
      if (!(await uploadPending(form))) return;
    } catch {
      formError.textContent = 'Could not reach the server. Please try again.';
      formError.classList.remove('hidden');
      saveBtn.disabled = false;
      return;
    }
    const all = Object.fromEntries(fields.map((f) => [f.name, FIELD_TYPES[f.type].read(form, f)]));
    // An edit sends only the fields that changed, so a field that could not load (a failed diet or
    // picture list) is never overwritten with an empty value.
    const body = editingId ? Object.fromEntries(Object.entries(all).filter(([name, value]) => JSON.stringify(value) !== initial[name])) : all;
    if (editingId && !Object.keys(body).length) {
      saveBtn.disabled = false;
      dialog.close();
      return;
    }
    try {
      const res = await apiFetch(editingId ? `${url}/${editingId}` : url, {
        method: editingId ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const { error, fields: fieldMessages } = await readError(res);
        showFieldErrors(form, fieldMessages);
        if (!Object.keys(fieldMessages).length) {
          formError.textContent = error;
          formError.classList.remove('hidden');
        }
        return;
      }
      dialog.close();
      toast(editingId ? 'Saved.' : 'Added.');
      await load(editingId ? `[data-edit="${editingId}"]` : undefined);
    } catch {
      formError.textContent = 'Could not reach the server. Please try again.';
      formError.classList.remove('hidden');
    } finally {
      saveBtn.disabled = false;
    }
  }

  // ---- list ----
  function render(focusSelector) {
    emptyNote.classList.toggle('hidden', items.length > 0);
    list.classList.toggle('hidden', items.length === 0);
    list.innerHTML = items
      .map((item, index) => {
        const name = esc(labelOf(item) ?? `${itemLabel} ${index + 1}`);
        const move = (direction, label, disabled) =>
          `<button type="button" data-move="${direction}" data-id="${item.id}" aria-label="Move ${name} ${label}" class="${BUTTON} px-2" ${disabled ? 'disabled' : ''}><ion-icon name="arrow-${direction}-outline" aria-hidden="true"></ion-icon></button>`;
        return `<li class="flex flex-wrap items-center gap-3 px-4 py-3 sm:flex-nowrap" data-row="${item.id}">
          <div class="min-w-0 flex-1">${renderRow(item, { thumb })}</div>
          <div class="flex shrink-0 items-center gap-1.5">
            ${reorderable ? `${move('up', 'up', index === 0)}${move('down', 'down', index === items.length - 1)}` : ''}
            <button type="button" data-edit="${item.id}" class="${BUTTON}">Edit<span class="sr-only"> ${name}</span></button>
            ${deletable ? `<button type="button" data-delete="${item.id}" class="${BUTTON} text-rose-700">Delete<span class="sr-only"> ${name}</span></button>` : ''}
          </div>
        </li>`;
      })
      .join('');
    for (const selector of [focusSelector].flat()) {
      const target = selector && list.querySelector(selector);
      if (target) {
        target.focus();
        break;
      }
    }
  }

  async function load(focusSelector) {
    const error = document.getElementById('loadError');
    try {
      const res = await apiFetch(url);
      if (!res.ok) throw new Error('load failed');
      items = (await res.json()).items;
      error.classList.add('hidden');
      render(focusSelector);
    } catch {
      error.textContent = 'Could not load this list. Reload the page to try again.';
      error.classList.remove('hidden');
    }
  }

  async function move(id, direction) {
    const ids = items.map((item) => item.id);
    const from = ids.indexOf(id);
    const to = direction === 'up' ? from - 1 : from + 1;
    if (from < 0 || to < 0 || to >= ids.length) return;
    [ids[from], ids[to]] = [ids[to], ids[from]];
    const res = await apiFetch(`${url}/order`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids }),
    });
    if (!res.ok) toast((await readError(res)).error, 'error');
    // Keep the keyboard focus on the same item's button after the list is redrawn.
    await load(res.ok ? [`[data-move="${direction}"][data-id="${id}"]:not(:disabled)`, `[data-move][data-id="${id}"]:not(:disabled)`] : undefined);
  }

  async function remove(id) {
    const item = items.find((entry) => entry.id === id);
    const label = (item && labelOf(item)) ?? itemLabel;
    const sure = await confirmDialog({ title: `Delete ${itemLabel}?`, message: `"${label}" will be removed from the page. This cannot be undone.` });
    if (!sure) return;
    const res = await apiFetch(`${url}/${id}`, { method: 'DELETE' });
    if (!res.ok) {
      toast((await readError(res)).error, 'error');
      return;
    }
    toast('Deleted.');
    await load();
    addBtn.focus();
  }

  addBtn.addEventListener('click', () => openForm(null));
  list.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.dataset.edit) openForm(items.find((item) => item.id === Number(button.dataset.edit)));
    else if (button.dataset.delete) remove(Number(button.dataset.delete));
    else if (button.dataset.move) move(Number(button.dataset.id), button.dataset.move);
  });

  for (const f of fields.filter((field) => field.type === 'checkboxes' || field.type === 'select')) {
    try {
      const res = await apiFetch(`${API}/${f.optionsFrom}`);
      if (res.ok) options[f.name] = (await res.json()).items;
    } catch {
      /* the form then shows no choices; the error shows when saving */
    }
  }
  await load();
}
