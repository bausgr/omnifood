import { describe, it, expect } from 'vitest';
import { createEmailThrottle } from '../src/lib/throttle.js';

describe('email throttle', () => {
  it('allows the first send, blocks repeats inside the window, allows after it', () => {
    const throttle = createEmailThrottle({ windowMs: 1000 });
    expect(throttle.allow('a', 0)).toBe(true);
    expect(throttle.allow('a', 999)).toBe(false);
    expect(throttle.allow('a', 1000)).toBe(true);
  });

  it('keeps keys independent', () => {
    const throttle = createEmailThrottle({ windowMs: 1000 });
    expect(throttle.allow('a', 0)).toBe(true);
    expect(throttle.allow('b', 1)).toBe(true);
  });
});

describe('email throttle release', () => {
  it('release() lets the key through again (used when sending fails)', () => {
    const throttle = createEmailThrottle({ windowMs: 1000 });
    expect(throttle.allow('a', 0)).toBe(true);
    throttle.release('a');
    expect(throttle.allow('a', 1)).toBe(true);
  });
});
