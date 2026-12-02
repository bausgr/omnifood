import { describe, it, expect } from 'vitest';
import {
  text,
  wholeNumber,
  decimal,
  iconName,
  imagePath,
  fieldErrors,
  valuesOf,
  createValidator,
  idList,
  flag,
  lines,
} from '../src/admin/validate.js';

describe('text', () => {
  it('trims and returns the value', () => {
    expect(text('  Forbes ', { field: 'name', max: 80 })).toEqual({ value: 'Forbes' });
  });

  it('refuses blank, whitespace-only and non-string values when required', () => {
    for (const bad of ['', '   ', undefined, null, 5, ['a'], {}]) {
      expect(text(bad, { field: 'name', max: 80 })).toHaveProperty('error');
    }
  });

  it('refuses text over the maximum, counting after trimming', () => {
    expect(text(`${'a'.repeat(80)}  `, { field: 'name', max: 80 })).toEqual({ value: 'a'.repeat(80) });
    expect(text('a'.repeat(81), { field: 'name', max: 80 })).toHaveProperty('error');
  });

  it('turns an optional blank into null', () => {
    expect(text('  ', { field: 'subtitle', max: 120, required: false })).toEqual({ value: null });
    expect(text(undefined, { field: 'subtitle', max: 120, required: false })).toEqual({ value: null });
  });

  it('keeps HTML as typed (output is escaped where it is shown)', () => {
    expect(text('<b>x</b>', { field: 'title', max: 80 })).toEqual({ value: '<b>x</b>' });
  });
});

describe('wholeNumber', () => {
  it('accepts integers and digit strings inside the range', () => {
    expect(wholeNumber('400', { field: 'calories', min: 0, max: 5000 })).toEqual({ value: 400 });
    expect(wholeNumber(0, { field: 'calories', min: 0, max: 5000 })).toEqual({ value: 0 });
  });

  it('refuses blanks, junk, exponents, decimals and out-of-range numbers', () => {
    for (const bad of ['', '  ', '12abc', '1e3', '-1', '4.5', 5001, -1, 1.5, NaN, null, undefined, '0x10']) {
      expect(wholeNumber(bad, { field: 'calories', min: 0, max: 5000 })).toHaveProperty('error');
    }
  });
});

describe('decimal', () => {
  const rating = { field: 'rating', min: 0, max: 5, places: 1 };

  it('accepts a value with at most the allowed places and returns it as a string', () => {
    expect(decimal('4.5', rating)).toEqual({ value: '4.5' });
    expect(decimal(5, rating)).toEqual({ value: '5' });
    expect(decimal(' 0 ', rating)).toEqual({ value: '0' });
  });

  it('refuses too many places, out-of-range, exponents, signs, blanks and junk', () => {
    for (const bad of ['4.55', '5.1', '-1', '1e1', '+1', '', ' ', 'abc', '4,5', '.5', '5.', null, undefined, NaN]) {
      expect(decimal(bad, rating)).toHaveProperty('error');
    }
  });

  it('handles prices: two places, no negatives, no rounding', () => {
    const price = { field: 'price', min: 0, max: 9999.99, places: 2 };
    expect(decimal('399', price)).toEqual({ value: '399' });
    expect(decimal('12.50', price)).toEqual({ value: '12.50' });
    for (const bad of ['1e3', '-5', '9.999', '10000', '', 'abc']) {
      expect(decimal(bad, price)).toHaveProperty('error');
    }
  });
});

describe('iconName', () => {
  it('accepts lowercase ionicon names', () => {
    expect(iconName('leaf-outline', { field: 'icon' })).toEqual({ value: 'leaf-outline' });
  });

  it('refuses spaces, capitals, slashes, quotes and blanks', () => {
    for (const bad of ['Flame Outline', 'Flame', 'a/b', '"x"', '', undefined, 'x'.repeat(61)]) {
      expect(iconName(bad, { field: 'icon' })).toHaveProperty('error');
    }
  });
});

describe('imagePath', () => {
  const images = { isValid: (path) => path === 'img/logos/forbes.png' };

  it('accepts a path the image checker accepts', () => {
    expect(imagePath('img/logos/forbes.png', { field: 'logoUrl', images })).toEqual({ value: 'img/logos/forbes.png' });
  });

  it('refuses everything else, and blanks when required', () => {
    expect(imagePath('img/logos/other.png', { field: 'logoUrl', images })).toHaveProperty('error');
    expect(imagePath('', { field: 'logoUrl', images })).toHaveProperty('error');
    expect(imagePath(7, { field: 'logoUrl', images })).toHaveProperty('error');
  });

  it('turns an optional blank into null', () => {
    expect(imagePath('', { field: 'avatarUrl', images, required: false })).toEqual({ value: null });
  });
});

describe('fieldErrors and valuesOf', () => {
  it('returns null when every result is fine, and the values by field name', () => {
    const results = { name: { value: 'A' }, calories: { value: 4 } };
    expect(fieldErrors(results)).toBeNull();
    expect(valuesOf(results)).toEqual({ name: 'A', calories: 4 });
  });

  it('collects one message per bad field', () => {
    const results = { name: { error: 'Name is required.' }, calories: { value: 4 }, rating: { error: 'Rating is too high.' } };
    expect(fieldErrors(results)).toEqual({ fields: { name: 'Name is required.', rating: 'Rating is too high.' } });
  });
});

describe('createValidator', () => {
  const validate = createValidator({
    name: (value) => text(value, { field: 'name', name: 'Name', max: 10 }),
    calories: (value) => wholeNumber(value, { field: 'calories', name: 'Calories', min: 0, max: 5000 }),
  });

  it('checks every field of a full body and returns only the known ones', () => {
    expect(validate({ name: ' Soup ', calories: '120', extra: 'ignored' }, { partial: false })).toEqual({ data: { name: 'Soup', calories: 120 } });
  });

  it('collects every problem at once', () => {
    expect(validate({ name: '', calories: 'abc' }, { partial: false })).toEqual({
      fields: { name: 'Name is required.', calories: 'Calories must be a whole number.' },
    });
  });

  it('treats a missing field as an error on create but skips it on edit', () => {
    expect(validate({ name: 'Soup' }, { partial: false })).toHaveProperty('fields.calories');
    expect(validate({ name: 'Soup' }, { partial: true })).toEqual({ data: { name: 'Soup' } });
    expect(validate({}, { partial: true })).toEqual({ data: {} });
  });

  it('still checks a field that is present on edit, blank or not', () => {
    expect(validate({ name: '' }, { partial: true })).toHaveProperty('fields.name');
  });

  it('passes the images checker to the field checks', () => {
    const withImage = createValidator({ logo: (value, { images }) => imagePath(value, { field: 'logo', images }) });
    const images = { isValid: (value) => value === 'img/a.png' };
    expect(withImage({ logo: 'img/a.png' }, { partial: false, images })).toEqual({ data: { logo: 'img/a.png' } });
    expect(withImage({ logo: 'img/b.png' }, { partial: false, images })).toHaveProperty('fields.logo');
  });
});

describe('idList', () => {
  it('accepts a list of positive whole numbers, collapsing duplicates, and an empty list', () => {
    expect(idList([3, 1, 3, 2], { field: 'dietTypeIds', name: 'Diet types', max: 20 })).toEqual({ value: [3, 1, 2] });
    expect(idList([], { field: 'dietTypeIds', name: 'Diet types', max: 20 })).toEqual({ value: [] });
  });

  it('refuses anything that is not such a list', () => {
    for (const bad of [undefined, null, 'abc', '1,2', [1, '2'], [0], [-1], [1.5], [1, null], [NaN], {}, Array.from({ length: 21 }, (_, i) => i + 1)]) {
      expect(idList(bad, { field: 'dietTypeIds', name: 'Diet types', max: 20 }), JSON.stringify(bad)).toHaveProperty('error');
    }
  });
});

describe('flag', () => {
  it('accepts true and false only', () => {
    expect(flag(true, { field: 'isShown', name: 'Shown' })).toEqual({ value: true });
    expect(flag(false, { field: 'isShown', name: 'Shown' })).toEqual({ value: false });
    for (const bad of ['yes', 'true', 1, 0, null, undefined, []]) {
      expect(flag(bad, { field: 'isShown', name: 'Shown' }), String(bad)).toHaveProperty('error');
    }
  });
});

describe('lines', () => {
  const opts = { field: 'attributes', name: 'Included items', min: 1, max: 10, maxLength: 120 };

  it('accepts a list of text lines, trimmed, keeping blank lines as spacers', () => {
    expect(lines([' 1 meal per day ', '', '**2 meals** per day'], opts)).toEqual({ value: ['1 meal per day', '', '**2 meals** per day'] });
  });

  it('refuses a non-list, a non-text item, too few, too many, or a too long line', () => {
    const bad = ['text', null, undefined, {}, [], ['ok', 5], ['ok', null], Array.from({ length: 11 }, () => 'x'), ['a'.repeat(121)]];
    for (const value of bad) expect(lines(value, opts), JSON.stringify(value)).toHaveProperty('error');
  });
});
