// Sign-in page.
import { API, csrfHeaders } from './auth.js';

const notice = document.getElementById('notice');
const emailInput = document.getElementById('email');
const passwordInput = document.getElementById('password');
const submitBtn = document.getElementById('submitBtn');

function showNotice(message, kind) {
  notice.className = `mt-6 rounded-lg px-4 py-3 text-sm ${kind === 'error' ? 'bg-rose-50 text-rose-700' : 'bg-brand-50 text-brand-700'}`;
  notice.textContent = message;
}

function setFieldError(input, message) {
  const error = document.getElementById(`${input.id}Error`);
  if (message) input.setAttribute('aria-invalid', 'true');
  else input.removeAttribute('aria-invalid');
  error.textContent = message || '';
  error.classList.toggle('hidden', !message);
}

// Returns the first invalid input (or null).
function validate() {
  let firstInvalid = null;
  if (!emailInput.value.trim()) {
    setFieldError(emailInput, 'Enter your email address.');
    firstInvalid = emailInput;
  } else if (!emailInput.checkValidity()) {
    setFieldError(emailInput, 'Enter a valid email address, like name@example.com.');
    firstInvalid = emailInput;
  } else {
    setFieldError(emailInput, '');
  }
  if (!passwordInput.value) {
    setFieldError(passwordInput, 'Enter your password.');
    firstInvalid ??= passwordInput;
  } else {
    setFieldError(passwordInput, '');
  }
  return firstInvalid;
}

async function signIn() {
  submitBtn.disabled = true;
  showNotice('Signing in…');
  try {
    if (!csrfHeaders()['X-CSRF-Token']) await fetch(`${API}/auth/me`); // any API response sets the cookie
    const res = await fetch(`${API}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...csrfHeaders() },
      body: JSON.stringify({
        email: emailInput.value.trim(),
        password: passwordInput.value,
        remember: document.getElementById('remember').checked,
      }),
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      showNotice(body.error || 'Sign-in failed. Please try again.', 'error');
      passwordInput.focus();
      return;
    }
    showNotice('Signed in. Opening the dashboard…');
    window.location.replace('dashboard.html');
  } catch {
    showNotice('Could not reach the server. Please try again.', 'error');
  } finally {
    submitBtn.disabled = false;
  }
}

document.getElementById('togglePw').addEventListener('click', function togglePassword() {
  const show = passwordInput.type === 'password';
  passwordInput.type = show ? 'text' : 'password';
  this.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
  this.setAttribute('aria-pressed', String(show));
  this.innerHTML = `<ion-icon name="${show ? 'eye-off-outline' : 'eye-outline'}" aria-hidden="true" class="text-base"></ion-icon>`;
});

document.getElementById('loginForm').addEventListener('submit', (event) => {
  event.preventDefault();
  const firstInvalid = validate();
  if (firstInvalid) {
    showNotice('Please fix the highlighted fields.', 'error');
    firstInvalid.focus();
    return;
  }
  signIn();
});

[emailInput, passwordInput].forEach((input) =>
  input.addEventListener('input', () => {
    if (input.getAttribute('aria-invalid')) setFieldError(input, '');
  }),
);

// Already signed in? Skip the form.
fetch(`${API}/auth/me`).then((res) => {
  if (res.ok) window.location.replace('dashboard.html');
});
