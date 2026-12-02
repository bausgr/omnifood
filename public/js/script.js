'use strict';

/* Mobile navigation: the button opens and closes the full-screen menu. */
function initMobileNav() {
  const header = document.querySelector('.header');
  const button = document.querySelector('.btn-mobile-nav');
  const nav = document.getElementById(button.getAttribute('aria-controls'));

  const links = () => [...nav.querySelectorAll('a')];
  const isOverlay = () => getComputedStyle(button).display !== 'none';

  function setOpen(open, { restoreFocus = false } = {}) {
    header.classList.toggle('nav-open', open);
    button.setAttribute('aria-expanded', String(open));
    button.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    if (open) links()[0]?.focus();
    if (!open && restoreFocus) button.focus();
  }

  // While the full-screen menu is open, Tab cycles through its links and the close button
  // instead of moving to page content hidden behind the overlay.
  header.addEventListener('keydown', (event) => {
    if (event.key !== 'Tab' || !header.classList.contains('nav-open') || !isOverlay()) return;
    const items = [...links(), button];
    const index = items.indexOf(document.activeElement);
    const next = event.shiftKey ? index - 1 : index + 1;
    if (index === -1 || next < 0 || next >= items.length) {
      event.preventDefault();
      items[event.shiftKey ? items.length - 1 : 0].focus();
    }
  });

  button.addEventListener('click', () => {
    setOpen(!header.classList.contains('nav-open'));
  });

  nav.addEventListener('click', (event) => {
    if (event.target.closest('a')) setOpen(false);
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && header.classList.contains('nav-open')) {
      setOpen(false, { restoreFocus: true });
    }
  });
}

/* Sticky header: fix the header once the hero has scrolled out of view. */
function initStickyHeader() {
  const hero = document.querySelector('.section-hero');
  if (!hero || !('IntersectionObserver' in window)) return;

  const observer = new IntersectionObserver(
    ([entry]) => {
      document.body.classList.toggle('sticky', !entry.isIntersecting);
    },
    { root: null, threshold: 0, rootMargin: '-80px' },
  );
  observer.observe(hero);
}

/* Sign-up form: posts JSON to /api/signup and shows the result in the form. */
function initSignupForm() {
  const form = document.querySelector('.cta-form');
  if (!form) return;
  const button = form.querySelector('button[type="submit"]');
  const status = form.querySelector('.form-status');
  const buttonText = button.textContent;

  function clearErrors() {
    form.querySelectorAll('[data-field-error]').forEach((el) => {
      el.textContent = '';
    });
    form.querySelectorAll('[aria-invalid]').forEach((el) => el.removeAttribute('aria-invalid'));
    status.textContent = '';
  }

  function showFieldErrors(fields) {
    let first = null;
    for (const [name, message] of Object.entries(fields)) {
      const field = form.elements.namedItem(name);
      const error = form.querySelector(`[data-field-error="${name}"]`);
      if (error) error.textContent = message;
      if (field) {
        field.setAttribute('aria-invalid', 'true');
        first = first || field;
      }
    }
    if (first) first.focus();
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    clearErrors();
    button.disabled = true;
    button.textContent = 'Signing up…';

    const data = Object.fromEntries(new FormData(form));
    try {
      const response = await fetch('/api/signup', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(data),
      });
      const body = await response.json().catch(() => ({}));

      if (response.ok) {
        form.reset();
        status.textContent =
          'Almost there! Check your inbox and click the button in our email to confirm your registration.';
      } else if (response.status === 400 && body.fields) {
        status.textContent = body.error || 'Please check the form.';
        showFieldErrors(body.fields);
      } else {
        status.textContent = body.error || 'Something went wrong. Please try again.';
      }
    } catch {
      status.textContent = 'Something went wrong. Please try again.';
    } finally {
      button.disabled = false;
      button.textContent = buttonText;
    }
  });
}

/* Confirmation: the email links to /?confirm=<token>. Confirming takes a real click,
   so mail scanners that open links don't confirm people automatically. */
function initConfirmNotice() {
  const notice = document.querySelector('.confirm-notice');
  if (!notice) return;
  const text = notice.querySelector('.confirm-notice-text');
  const confirmButton = notice.querySelector('.confirm-notice-confirm');
  const signupLink = notice.querySelector('.confirm-notice-signup');
  const closeButton = notice.querySelector('.confirm-notice-close');

  function hide() {
    notice.hidden = true;
  }

  closeButton.addEventListener('click', hide);
  signupLink.addEventListener('click', hide);
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !notice.hidden) hide();
  });

  const params = new URLSearchParams(window.location.search);
  const token = params.get('confirm');
  if (!token) return;

  // Take the token out of the address bar (and browser history).
  params.delete('confirm');
  const query = params.toString();
  history.replaceState(null, '', window.location.pathname + (query ? `?${query}` : '') + window.location.hash);

  text.textContent = 'Confirm your Omnifood registration';
  confirmButton.hidden = false;
  notice.hidden = false;
  confirmButton.focus();

  confirmButton.addEventListener('click', async () => {
    confirmButton.disabled = true;
    let message = 'Something went wrong. Please try again.';
    let showSignup = false;
    let done = false;
    try {
      const response = await fetch('/api/confirm', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ token }),
      });
      if (response.ok) {
        message = "You're confirmed. Welcome to Omnifood!";
        done = true;
      } else if (response.status === 410) {
        message = 'This link has expired. Sign up again to get a new one.';
        showSignup = true;
        done = true;
      } else if (response.status === 400) {
        message = "This link isn't valid.";
        done = true;
      } else {
        const body = await response.json().catch(() => ({}));
        if (body.error) message = body.error;
      }
    } catch {
      // network error: keep the generic message and let them retry
    }
    text.textContent = message;
    signupLink.hidden = !showSignup;
    confirmButton.hidden = done;
    confirmButton.disabled = false;
    (done ? closeButton : confirmButton).focus();
  });
}

initMobileNav();
initStickyHeader();
initSignupForm();
initConfirmNotice();
