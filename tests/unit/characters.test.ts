import { describe, it, expect } from 'vitest';
import { CHARACTERS } from '../../src/game/characters';

describe('characters', () => {
  it('has three characters with the planned ids', () => {
    expect(CHARACTERS.map((c) => c.id)).toEqual(['emberVale', 'tidecaller', 'ironMantis']);
  });
  it('has unique ids and unique primary colours', () => {
    expect(new Set(CHARACTERS.map((c) => c.id)).size).toBe(3);
    expect(new Set(CHARACTERS.map((c) => c.colors.primary)).size).toBe(3);
  });
  it('keeps every stat in 1..5', () => {
    for (const c of CHARACTERS) for (const v of Object.values(c.stats)) {
      expect(v).toBeGreaterThanOrEqual(1);
      expect(v).toBeLessThanOrEqual(5);
    }
  });
  it('has short non-empty catchphrases', () => {
    for (const c of CHARACTERS) {
      expect(c.catchphrase.length).toBeGreaterThan(0);
      expect(c.catchphrase.length).toBeLessThanOrEqual(30);
    }
  });
});
