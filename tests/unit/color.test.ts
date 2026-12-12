import { describe, it, expect } from 'vitest';
import { readableOn, contrast } from '../../src/ui/color';
import { CHARACTERS } from '../../src/game/characters';

describe('readableOn', () => {
  it('makes every character name readable on the dark background', () => {
    for (const c of CHARACTERS) expect(contrast(readableOn(c.colors.primary), '#14151c')).toBeGreaterThanOrEqual(4.5);
  });
  it('leaves an already readable colour unchanged', () => {
    expect(readableOn('#ffffff')).toBe('#ffffff');
    expect(readableOn('#d9622b')).toBe('#d9622b');
  });
  it('lightens dark plum', () => {
    expect(readableOn('#6b2d5c')).not.toBe('#6b2d5c');
  });
});
