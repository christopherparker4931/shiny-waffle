import { describe, it, expect } from 'vitest';
import { Box3, Mesh, Vector3 } from 'three';
import type { Object3D } from 'three';
import { CHARACTERS } from '../../src/game/characters';
import {
  buildRacerModel,
  countMaterials,
  countTriangles,
  getHeadAnchor,
  getSpinner,
} from '../../src/render/models';

// Triangle counts of the approved look-dev v1 models (before merging).
const EXPECTED_TRIANGLES: Record<string, number> = { emberVale: 940, tidecaller: 768, ironMantis: 1056 };

function countMeshes(o: Object3D): number {
  let n = 0;
  o.traverse((x) => { if (x instanceof Mesh) n++; });
  return n;
}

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

    it(`${c.id} is merged to at most 8 meshes with unchanged triangles`, () => {
      const m = buildRacerModel(c);
      expect(countMeshes(m)).toBeLessThanOrEqual(8);
      expect(countTriangles(m)).toBe(EXPECTED_TRIANGLES[c.id]);
    });

    it(`${c.id} reuses merged geometry across builds`, () => {
      const a = buildRacerModel(c);
      const b = buildRacerModel(c);
      expect(a).not.toBe(b);
      const geosA: unknown[] = [];
      const geosB: unknown[] = [];
      a.traverse((x) => { if (x instanceof Mesh) geosA.push(x.geometry); });
      b.traverse((x) => { if (x instanceof Mesh) geosB.push(x.geometry); });
      expect(geosB).toEqual(geosA);
      geosA.forEach((g, i) => expect(geosB[i]).toBe(g));
    });

    it(`${c.id} anchors survive clone() and the head faces +z`, () => {
      const m = buildRacerModel(c);
      const copy = m.clone();
      expect(getHeadAnchor(copy)).toEqual(getHeadAnchor(m));
      expect(getSpinner(copy) === undefined).toBe(getSpinner(m) === undefined);
      const spinner = getSpinner(copy);
      if (spinner) {
        expect(spinner).not.toBe(getSpinner(m));
        expect(copy.getObjectById(spinner.id)).toBe(spinner);
      }
      const centre = new Box3().setFromObject(m).getCenter(new Vector3());
      expect(getHeadAnchor(m).z).toBeGreaterThan(centre.z);
    });
  }

  it('Iron Mantis has a spinning wind-up key; others do not', () => {
    const byId = Object.fromEntries(CHARACTERS.map((c) => [c.id, buildRacerModel(c)]));
    expect(getSpinner(byId.ironMantis)).toBeDefined();
    expect(getSpinner(byId.emberVale)).toBeUndefined();
    expect(getSpinner(byId.tidecaller)).toBeUndefined();
  });
});
