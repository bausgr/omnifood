// Session helpers for the signed-in admin pages. The tokens live in httpOnly cookies; this script
// never sees them. Every API call goes through apiFetch, which adds the CSRF header.

export const API = '/api/admin';
const SIGN_IN_PAGE = '/admin/';

let refreshing = null;

// CSRF double-submit: the server sets a readable csrf_token cookie; echo it in a header.
export function csrfHeaders() {
  const match = document.cookie.match(/(?:^|;\s*)csrf_token=([^;]+)/);
  return match ? { 'X-CSRF-Token': decodeURIComponent(match[1]) } : {};
}

export function withCsrf(options = {}) {
  return { ...options, headers: { ...csrfHeaders(), ...options.headers } };
}

// POST /refresh once, even when several requests hit 401 at the same moment.
function refreshSession() {
  refreshing ??= fetch(`${API}/auth/refresh`, withCsrf({ method: 'POST' }))
    .then((res) => res.ok)
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

// fetch() for the admin API. On 401 it renews the session once and retries (the form the editor was
// filling in stays on screen); when that fails too it goes to the sign-in page.
export async function apiFetch(url, options = {}) {
  if (!csrfHeaders()['X-CSRF-Token']) await fetch(`${API}/auth/me`); // any API response sets the cookie
  let res = await fetch(url, withCsrf(options));
  if (res.status === 401 && (await refreshSession())) res = await fetch(url, withCsrf(options));
  if (res.status === 401) {
    window.location.replace(SIGN_IN_PAGE);
    throw new Error('Not signed in');
  }
  return res;
}

const ROLE_LABELS = { ADMIN: 'Administrator' };

function fillUser(user) {
  const initials = user.name
    .split(/\s+/)
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
  document.querySelectorAll('[data-user-name]').forEach((el) => (el.textContent = user.name));
  document.querySelectorAll('[data-user-first-name]').forEach((el) => (el.textContent = user.name.split(' ')[0]));
  document.querySelectorAll('[data-user-initials]').forEach((el) => (el.textContent = initials));
  document.querySelectorAll('[data-user-role]').forEach((el) => (el.textContent = ROLE_LABELS[user.role] || user.role));
}

// Call on page load: shows the page once the session is confirmed, else redirects to sign-in.
// Sets body[data-role] for page scripts.
export async function requireSession() {
  const res = await apiFetch(`${API}/auth/me`);
  const { user } = await res.json();
  fillUser(user);
  document.body.dataset.role = user.role;
  document.body.classList.remove('invisible');

  document.getElementById('logoutForm')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    await fetch(`${API}/auth/logout`, withCsrf({ method: 'POST' })).catch(() => {});
    window.location.replace(SIGN_IN_PAGE);
  });
  return user;
}
