// Users: the administrator accounts that can sign in to this admin area. Add, edit and delete.
// (Website sign-ups are not shown here and are never touched: see the Customers page.)
import { API, apiFetch, requireSession } from './auth.js';
import { renderShell } from './layout.js';
import { confirmDialog, esc, readError, showFieldErrors, toast } from './ui.js';
import { ACCEPTED_PICTURES, imageSrc, pictureProblem, uploadPicture } from './upload.js';

const INPUT = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100 aria-[invalid=true]:border-rose-700';
const BUTTON = 'inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-brand-500 disabled:cursor-not-allowed disabled:opacity-50';
const PILL = 'ml-1.5 rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset';
const url = `${API}/users`;

renderShell();
await requireSession();

const slot = document.getElementById('editor-slot');
slot.innerHTML = `
  <div class="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
    <div>
      <h1 class="text-2xl font-semibold tracking-tight text-slate-900">Users</h1>
      <p class="mt-1 text-sm text-slate-600">The administrators who can sign in to this admin area. Website sign-ups are not listed here.</p>
    </div>
    <button type="button" id="addBtn" class="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-brand-700 focus:outline-none focus:ring-2 focus:ring-brand-500 focus:ring-offset-2">
      <ion-icon name="add-outline" aria-hidden="true" class="text-lg"></ion-icon>Add user
    </button>
  </div>
  <p id="loadError" class="mb-4 hidden rounded-lg bg-rose-50 px-4 py-3 text-sm text-rose-700" role="alert"></p>
  <ul id="items" class="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white"></ul>`;

const list = document.getElementById('items');
const addBtn = document.getElementById('addBtn');
let items = [];
let editingId = null;
let initial = {};
let me = null;

try {
  const res = await apiFetch(`${API}/auth/me`);
  me = (await res.json()).user;
} catch {
  /* the list still works; only the "You" marker is missing */
}

// ---- dialog ----
const dialog = document.createElement('dialog');
dialog.className = 'w-full max-w-lg rounded-xl p-0 shadow-xl backdrop:bg-slate-900/50';
dialog.setAttribute('aria-labelledby', 'editTitle');
document.body.append(dialog);

function field(name, label, input, help) {
  return `<div>
    <label for="field-${name}" class="mb-1.5 block text-sm font-medium text-slate-700">${label}</label>
    ${input}
    ${help ? `<p class="mt-1 text-xs text-slate-600">${help}</p>` : ''}
    <p id="${name}-error" data-field-error="${name}" class="mt-1.5 hidden text-sm text-rose-700"></p>
  </div>`;
}

// The photo field: the stored path and, when a new file was chosen, the file (uploaded on save).
const photo = { path: '', file: null, previewUrl: null };

function setPhoto(form, { path, file }) {
  if (photo.previewUrl) URL.revokeObjectURL(photo.previewUrl);
  photo.path = path;
  photo.file = file;
  photo.previewUrl = file ? URL.createObjectURL(file) : null;
  const shown = photo.previewUrl ?? (path ? imageSrc(path) : '');
  const preview = form.querySelector('#avatarPreview');
  preview.src = shown;
  preview.classList.toggle('hidden', !shown);
  form.querySelector('#avatarClear').classList.toggle('hidden', !shown);
}

function drawForm(isNew) {
  dialog.innerHTML = `
    <form id="editForm" novalidate class="p-6">
      <h2 id="editTitle" class="text-lg font-semibold text-slate-900"></h2>
      <p id="formError" class="mt-3 hidden rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700" role="alert"></p>
      <div class="mt-4 space-y-4">
        ${field('name', 'Name', `<input id="field-name" name="name" type="text" autocomplete="off" maxlength="80" class="${INPUT}" aria-describedby="name-error" />`)}
        ${field('email', 'Email address', `<input id="field-email" name="email" type="email" autocomplete="off" maxlength="254" class="${INPUT}" aria-describedby="email-error" />`)}
        ${field(
          'avatarUrl',
          'Photo (optional)',
          `<input id="field-avatarUrl" name="avatarUrl" type="file" accept="${ACCEPTED_PICTURES}" class="${INPUT} file:mr-3 file:rounded-md file:border-0 file:bg-slate-100 file:px-3 file:py-1 file:text-sm file:font-medium file:text-slate-700" aria-describedby="avatarUrl-error" />
           <div class="mt-2 flex items-center gap-3">
             <img id="avatarPreview" src="" alt="Preview" class="hidden h-16 w-16 rounded-full border border-slate-200 bg-slate-50 object-cover" />
             <button type="button" id="avatarClear" class="${BUTTON} hidden">Remove photo</button>
           </div>`,
        )}
        ${field(
          'password',
          isNew ? 'Password' : 'New password',
          `<input id="field-password" name="password" type="password" autocomplete="new-password" maxlength="200" class="${INPUT}" aria-describedby="password-error" />`,
          isNew ? 'At least 12 characters.' : 'Leave empty to keep the current password. At least 12 characters. Changing it signs this person out everywhere.',
        )}
        ${
          isNew
            ? ''
            : field(
                'currentPassword',
                'Your own password',
                `<input id="field-currentPassword" name="currentPassword" type="password" autocomplete="current-password" maxlength="200" class="${INPUT}" aria-describedby="currentPassword-error" />`,
                'Needed only when you change the email or the password, to confirm it is really you.',
              )
        }
        ${
          isNew
            ? ''
            : `<div><label for="field-isActive" class="flex items-center gap-2 text-sm font-medium text-slate-700"><input id="field-isActive" name="isActive" type="checkbox" class="h-4 w-4 rounded border-slate-300 accent-brand-600" />Can sign in</label>
               <p class="mt-1 text-xs text-slate-600">Untick to switch the account off without deleting it. This signs the person out everywhere.</p>
               <p id="isActive-error" data-field-error="isActive" class="mt-1.5 hidden text-sm text-rose-700"></p></div>`
        }
      </div>
      <div class="mt-6 flex justify-end gap-2">
        <button type="button" id="cancelBtn" class="${BUTTON}">Cancel</button>
        <button type="submit" id="saveBtn" class="rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700 focus:outline-none focus:ring-2 focus:ring-brand-500 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50">Save</button>
      </div>
    </form>`;
  const form = dialog.querySelector('form');
  form.addEventListener('submit', save);
  form.querySelector('#cancelBtn').addEventListener('click', () => dialog.close());
  form.elements.avatarUrl.addEventListener('change', (event) => {
    const file = event.target.files[0];
    showFieldErrors(form, {});
    const problem = file ? pictureProblem(file) : null;
    if (problem) {
      event.target.value = '';
      showFieldErrors(form, { avatarUrl: problem });
      return;
    }
    setPhoto(form, { path: photo.path, file: file ?? null });
  });
  form.querySelector('#avatarClear').addEventListener('click', () => {
    form.elements.avatarUrl.value = '';
    setPhoto(form, { path: '', file: null });
    form.elements.avatarUrl.focus();
  });
  return form;
}

const readForm = (form) => ({
  name: form.elements.name.value,
  email: form.elements.email.value,
  password: form.elements.password.value,
  avatarUrl: photo.path,
  ...(form.elements.isActive ? { isActive: form.elements.isActive.checked } : {}),
  ...(form.elements.currentPassword ? { currentPassword: form.elements.currentPassword.value } : {}),
});

function openForm(item) {
  editingId = item?.id ?? null;
  const form = drawForm(!item);
  setPhoto(form, { path: item?.avatarUrl ?? '', file: null });
  form.querySelector('#editTitle').textContent = item ? 'Edit user' : 'Add user';
  if (item) {
    form.elements.name.value = item.name;
    form.elements.email.value = item.email;
    form.elements.isActive.checked = item.isActive;
  }
  initial = JSON.stringify(readForm(form));
  dialog.showModal();
  form.elements.name.focus();
}

async function save(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const saveBtn = form.querySelector('#saveBtn');
  const formError = form.querySelector('#formError');
  formError.classList.add('hidden');
  if (photo.file) {
    saveBtn.disabled = true;
    try {
      const result = await uploadPicture('users', photo.file);
      if (result.error) {
        showFieldErrors(form, { avatarUrl: result.error });
        saveBtn.disabled = false;
        return;
      }
      photo.path = result.path; // stored now; saving again never uploads twice
      photo.file = null;
    } catch {
      formError.textContent = 'Could not reach the server. Please try again.';
      formError.classList.remove('hidden');
      saveBtn.disabled = false;
      return;
    }
  }
  const all = readForm(form);
  let body = all;
  if (editingId) {
    // Send only what changed; an empty password field means "keep the current one".
    const before = JSON.parse(initial);
    body = Object.fromEntries(Object.entries(all).filter(([key, value]) => key !== 'currentPassword' && value !== before[key] && !(key === 'password' && value === '')));
    // Changing the email or the password also sends your own password for confirmation.
    if (body.email !== undefined || body.password !== undefined) body.currentPassword = all.currentPassword;
    if (!Object.keys(body).length) {
      saveBtn.disabled = false;
      dialog.close();
      return;
    }
  }
  saveBtn.disabled = true;
  try {
    const res = await apiFetch(editingId ? `${url}/${editingId}` : url, {
      method: editingId ? 'PATCH' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const { error, fields = {} } = await readError(res);
      showFieldErrors(form, fields);
      if (!Object.keys(fields).length) {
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
  list.innerHTML = items
    .map((item) => {
      const self = item.id === me?.id;
      const name = esc(item.name);
      const pills = [
        self ? `<span class="${PILL} bg-brand-50 text-brand-700 ring-brand-500/20">You</span>` : '',
        !item.isActive ? `<span class="${PILL} bg-slate-100 text-slate-600 ring-slate-500/20">Switched off</span>` : '',
      ].join('');
      return `<li class="flex flex-wrap items-center gap-3 px-4 py-3 sm:flex-nowrap">
        ${item.avatarUrl ? `<img src="${esc(imageSrc(item.avatarUrl))}" alt="" class="h-10 w-10 shrink-0 rounded-full border border-slate-200 bg-slate-50 object-cover" />` : ''}
        <div class="min-w-0 flex-1">
          <p class="truncate text-sm font-medium text-slate-900">${name}${pills}</p>
          <p class="truncate text-sm text-slate-600">${esc(item.email)}</p>
        </div>
        <div class="flex shrink-0 items-center gap-1.5">
          <button type="button" data-edit="${item.id}" class="${BUTTON}">Edit<span class="sr-only"> ${name}</span></button>
          <button type="button" data-delete="${item.id}" class="${BUTTON} text-rose-700" ${self ? 'disabled title="You cannot delete your own account"' : ''}>Delete<span class="sr-only"> ${name}</span></button>
        </div>
      </li>`;
    })
    .join('');
  if (focusSelector) list.querySelector(focusSelector)?.focus();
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
    error.textContent = 'Could not load the users. Reload the page to try again.';
    error.classList.remove('hidden');
  }
}

async function remove(id) {
  const item = items.find((entry) => entry.id === id);
  const sure = await confirmDialog({ title: 'Delete user?', message: `"${item?.name ?? 'This user'}" will no longer be able to sign in. This cannot be undone.` });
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
});

await load();
