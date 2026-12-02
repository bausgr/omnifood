// Small field checks for the admin API. Each returns { value } or { error }, so a block validator
// can collect every problem at once and the form can show a message under each field.
// Text is stored as typed (HTML included): it is escaped wherever it is shown.

const label = (field, name) => name ?? field;

export function text(value, { field, name, max, required = true }) {
  const shown = label(field, name);
  const blank = value === undefined || value === null || (typeof value === 'string' && value.trim() === '');
  if (blank) return required ? { error: `${shown} is required.` } : { value: null };
  if (typeof value !== 'string') return { error: `${shown} must be text.` };
  const trimmed = value.trim();
  if (trimmed.length > max) return { error: `${shown} must be at most ${max} characters.` };
  return { value: trimmed };
}

export function wholeNumber(value, { field, name, min, max }) {
  const shown = label(field, name);
  const asText = typeof value === 'number' ? String(value) : typeof value === 'string' ? value.trim() : '';
  if (!/^-?\d+$/.test(asText)) return { error: `${shown} must be a whole number.` };
  const number = Number(asText);
  if (!Number.isSafeInteger(number) || number < min || number > max) {
    return { error: `${shown} must be between ${min} and ${max}.` };
  }
  return { value: number };
}

// Decimal numbers stay strings (Prisma Decimal), so nothing is rounded on the way.
export function decimal(value, { field, name, min, max, places }) {
  const shown = label(field, name);
  const asText = typeof value === 'number' ? String(value) : typeof value === 'string' ? value.trim() : '';
  const match = /^-?(\d+)(?:\.(\d+))?$/.exec(asText);
  if (!match) return { error: `${shown} must be a number like 4.5.` };
  if ((match[2] ?? '').length > places) {
    return { error: places === 0 ? `${shown} must be a whole number.` : `${shown} can have at most ${places} decimal place${places === 1 ? '' : 's'}.` };
  }
  const number = Number(asText);
  if (number < min || number > max) return { error: `${shown} must be between ${min} and ${max}.` };
  return { value: asText };
}

export function iconName(value, { field, name }) {
  const shown = label(field, name);
  if (typeof value !== 'string' || !/^[a-z0-9-]{1,60}$/.test(value)) {
    return { error: `${shown} must be an icon name like leaf-outline.` };
  }
  return { value };
}

export function imagePath(value, { field, name, images, required = true }) {
  const shown = label(field, name);
  if (value === undefined || value === null || value === '') {
    return required ? { error: `${shown} is required.` } : { value: null };
  }
  if (!images.isValid(value)) return { error: `${shown} must be an existing image from the picture list.` };
  return { value };
}

// A list of text lines (for example what a plan includes). Blank lines are allowed: they are layout spacers.
export function lines(value, { field, name, min, max, maxLength }) {
  const shown = label(field, name);
  if (!Array.isArray(value) || value.length < min || value.length > max || !value.every((line) => typeof line === 'string')) {
    return { error: `${shown} needs ${min} to ${max} lines of text.` };
  }
  const trimmed = value.map((line) => line.trim());
  if (trimmed.some((line) => line.length > maxLength)) return { error: `Each line of ${shown} must be at most ${maxLength} characters.` };
  return { value: trimmed };
}

// A yes/no switch: only the JSON values true and false.
export function flag(value, { field, name }) {
  return typeof value === 'boolean' ? { value } : { error: `${label(field, name)} must be yes or no.` };
}

// A list of ids picked in the form (for example diet types): positive whole numbers, duplicates collapsed.
// Whether the ids exist is the store's business.
export function idList(value, { field, name, max }) {
  const shown = label(field, name);
  const ok = Array.isArray(value) && value.length <= max && value.every((id) => Number.isInteger(id) && id > 0 && id <= 2_147_483_647);
  return ok ? { value: [...new Set(value)] } : { error: `${shown} must be chosen from the list.` };
}

// Builds a block's validator from one check per field: createValidator({ name: (value, { images }) => result }).
// The validator gets (body, { partial, images }): on create every field is checked (a missing one is
// an error); on edit (partial) only the fields present in the body are. Unknown keys are ignored.
export function createValidator(checks) {
  return (body, { partial = false, images } = {}) => {
    const source = body && typeof body === 'object' ? body : {};
    const results = {};
    for (const [field, check] of Object.entries(checks)) {
      if (partial && !Object.hasOwn(source, field)) continue;
      results[field] = check(source[field], { images, body: source });
    }
    return fieldErrors(results) ?? { data: valuesOf(results) };
  };
}

// { fieldName: result } -> null when all fine, else { fields: { fieldName: message } }.
export function fieldErrors(results) {
  const fields = {};
  for (const [field, result] of Object.entries(results)) if (result.error) fields[field] = result.error;
  return Object.keys(fields).length ? { fields } : null;
}

export function valuesOf(results) {
  return Object.fromEntries(Object.entries(results).map(([field, result]) => [field, result.value]));
}
