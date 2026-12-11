import { describe, expect, it } from 'vitest';
import { buildTrack } from '../../src/game/track';
import { lavaTemple } from '../../src/game/tracks/lavaTemple';

const track = buildTrack(lavaTemple);

describe('track', () => {
  it('has a plausible length', () => {
    expect(track.length).toBeGreaterThan(800);
    expect(track.length).toBeLessThan(1000);
  });

  it('project(sample(s).pos).s ~ s for 20 values', () => {
    for (let i = 0; i < 20; i++) {
      const s = (i / 20) * track.length + 0.37;
      const r = track.project(track.sample(s).pos);
      const d = Math.abs(r.s - s);
      expect(Math.min(d, track.length - d)).toBeLessThan(1);
      expect(Math.abs(r.lateral)).toBeLessThan(0.5);
    }
  });

  it('starts at startIndex point with unit tangent', () => {
    const p = lavaTemple.points[lavaTemple.startIndex];
    const a = track.sample(0);
    expect(Math.hypot(a.pos.x - p.x, a.pos.z - p.z)).toBeLessThan(0.5);
    expect(Math.hypot(a.tangent.x, a.tangent.z)).toBeCloseTo(1, 5);
  });

  it('classifies surfaces by lateral offset (positive = left)', () => {
    for (const s of [0, 100, 333, 600]) {
      const { pos, tangent } = track.sample(s);
      const left = { x: -tangent.z, z: tangent.x };
      const at = (l: number) => ({ x: pos.x + left.x * l, z: pos.z + left.z * l });
      expect(track.surfaceAt(pos)).toBe('road');
      expect(track.surfaceAt(at(9))).toBe('offroad');
      expect(track.surfaceAt(at(-9))).toBe('offroad');
      expect(track.surfaceAt(at(14))).toBe('wall');
      expect(track.project(at(5)).lateral).toBeCloseTo(5, 0);
      expect(track.project(at(-5)).lateral).toBeCloseTo(-5, 0);
    }
  });

  it('wraps s', () => {
    const a = track.sample(track.length + 5).pos;
    const b = track.sample(5).pos;
    expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeLessThan(1e-6);
    const c = track.sample(-5).pos;
    const d = track.sample(track.length - 5).pos;
    expect(Math.hypot(c.x - d.x, c.z - d.z)).toBeLessThan(1e-6);
  });

  it('checkpoints', () => {
    expect(track.checkpointAt(0)).toBe(0);
    expect(track.checkpointAt(track.length - 1)).toBe(11);
    expect(track.checkpointAt(track.length + 1)).toBe(0);
    expect(track.checkpointAt(-1)).toBe(11);
  });

  it('project is correct for points far off track', () => {
    const r = track.project({ x: 1e4, z: 1e4 });
    expect(Number.isFinite(r.s)).toBe(true);
    expect(track.surfaceAt({ x: 1e4, z: 1e4 })).toBe('wall');
  });

  it('Lava Temple does not overlap itself across the infield', () => {
    const min = lavaTemple.width + 2 * lavaTemple.offroadWidth;
    const N = Math.floor(track.length / 2);
    const step = track.length / N;
    const pts = Array.from({ length: N }, (_, i) => track.sample(i * step).pos);
    for (let i = 0; i < N; i++) {
      for (let j = i + 1; j < N; j++) {
        const along = Math.min((j - i) * step, track.length - (j - i) * step);
        if (along <= min * 1.6) continue;
        const d = Math.hypot(pts[i].x - pts[j].x, pts[i].z - pts[j].z);
        expect(d, `s=${i * step} vs ${j * step}`).toBeGreaterThan(min);
      }
    }
  });
});
