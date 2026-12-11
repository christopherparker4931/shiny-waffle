import { describe, it, expect } from 'vitest';
import { Box3 } from 'three';
import { CHARACTERS } from '../../src/game/characters';
import { buildRacerModel, countMaterials, countTriangles } from '../../src/render/models';

describe('racer models', () => {
  for (const c of CHARACTERS) {
    it(`${c.id} fits the triangle, material and size budget (within the 1.2 m collision radius)`, () => {
      const m = buildRacerModel(c);
      expect(countTriangles(m)).toBeLessThanOrEqual(1500);
      expect(countMaterials(m)).toBeLessThanOrEqual(6);
      const box = new Box3().setFromObject(m);
      expect(box.min.y).toBeCloseTo(0, 2);
      expect(box.max.x - box.min.x).toBeLessThanOrEqual(1.8);
      expect(box.max.z - box.min.z).toBeLessThanOrEqual(2.0);
    });
  }
});
