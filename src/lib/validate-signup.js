// Hand-written validation for the sign-up form (no schema library in this project).
export const HEARD_FROM_VALUES = ['friends', 'youtube', 'podcast', 'ad', 'others'];

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// Letters (any language), spaces, hyphens, apostrophes and dots only, so the name
// can't carry links or other text into the welcome email.
const NAME_PATTERN = /^[\p{L}\p{M}][\p{L}\p{M}' .-]*$/u;

export function validateSignup(body) {
  const input = body && typeof body === 'object' && !Array.isArray(body) ? body : {};
  const fields = {};

  const fullName = typeof input.fullName === 'string' ? input.fullName.trim().replace(/\s+/g, ' ') : null;
  if (fullName === null || fullName.length < 2 || fullName.length > 80) {
    fields.fullName = 'Please enter your full name (2 to 80 characters).';
  } else if (!NAME_PATTERN.test(fullName)) {
    fields.fullName = 'Please use only letters, spaces, hyphens and apostrophes in your name.';
  }

  const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : null;
  if (email === null || email.length > 254 || !EMAIL_PATTERN.test(email)) {
    fields.email = 'Please enter a valid email address.';
  }

  const heardFrom = typeof input.heardFrom === 'string' ? input.heardFrom : null;
  if (!HEARD_FROM_VALUES.includes(heardFrom)) {
    fields.heardFrom = 'Please choose an option.';
  }

  const honeypot = typeof input.hp_check === 'string' ? input.hp_check : '';

  if (Object.keys(fields).length) return { ok: false, fields };
  return { ok: true, data: { fullName, email, heardFrom, honeypot } };
}
