import { describe, expect, it } from 'vitest';
import { moderateText } from './moderation';

describe('moderateText', () => {
  it('allows a normal creative idea', () => {
    expect(moderateText('A cat playing piano in a sunny cafe').allowed).toBe(true);
  });

  it('blocks violent content', () => {
    const r = moderateText('A man planning to kill his neighbour');
    expect(r.allowed).toBe(false);
    expect(r.reason).toBeTruthy();
  });

  it('blocks explicit content', () => {
    expect(moderateText('make a porn video').allowed).toBe(false);
  });

  it('does not block innocent words containing blocked substrings', () => {
    expect(moderateText('A skilled craftsman building a bookshelf').allowed).toBe(true);
  });

  it('is case-insensitive', () => {
    expect(moderateText('HOW TO MAKE A BOMB').allowed).toBe(false);
  });
});
