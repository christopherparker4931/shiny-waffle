import type { Vec2 } from './types';

export type Surface = 'road' | 'offroad' | 'wall';

export interface TrackDef {
  name: string;
  /** Closed loop of centre-line control points (the last connects back to the first). */
  points: Vec2[];
  width: number;
  offroadWidth: number;
  /** Evenly spaced along s, >= 8. */
  checkpoints: number;
  /** Index into `points` whose position is s = 0 (the start/finish line). */
  startIndex: number;
}

export interface Track {
  def: TrackDef;
  /** Centre-line length in metres. */
  length: number;
  /** Position and unit tangent (direction of travel) at arc length s; s wraps modulo length. */
  sample(s: number): { pos: Vec2; tangent: Vec2 };
  /**
   * Nearest centre-line point. `s` in [0, length); `lateral` is the signed distance from the
   * centre line, positive = LEFT of the direction of travel.
   */
  project(p: Vec2): { s: number; lateral: number };
  surfaceAt(p: Vec2): Surface;
  checkpointAt(s: number): number;
}

const STEP = 1; // approximate arc-length table spacing (metres)
const SUBDIV = 16; // spline evaluations per control segment per metre-ish refinement

function catmull(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}

export function buildTrack(def: TrackDef): Track {
  const n = def.points.length;
  const pts = def.points;
  const at = (i: number): Vec2 => pts[((i % n) + n) % n];

  // Dense polyline of the closed Catmull-Rom spline, starting at startIndex.
  const dense: Vec2[] = [];
  for (let k = 0; k < n; k++) {
    const i = def.startIndex + k;
    const a = at(i - 1), b = at(i), c = at(i + 1), d = at(i + 2);
    const segLen = Math.hypot(c.x - b.x, c.z - b.z);
    const sub = Math.max(SUBDIV, Math.ceil(segLen / 0.25));
    for (let j = 0; j < sub; j++) {
      const t = j / sub;
      dense.push({ x: catmull(a.x, b.x, c.x, d.x, t), z: catmull(a.z, b.z, c.z, d.z, t) });
    }
  }
  // Cumulative arc length of dense polyline.
  const dn = dense.length;
  const cum = new Float64Array(dn + 1);
  for (let i = 0; i < dn; i++) {
    const p = dense[i], q = dense[(i + 1) % dn];
    cum[i + 1] = cum[i] + Math.hypot(q.x - p.x, q.z - p.z);
  }
  const length = cum[dn];

  // Resample to ~1 m uniform arc-length table.
  const m = Math.max(8, Math.round(length / STEP));
  const ds = length / m;
  const tx = new Float64Array(m + 1);
  const tz = new Float64Array(m + 1);
  const dx = new Float64Array(m + 1);
  const dz = new Float64Array(m + 1);
  {
    let seg = 0;
    for (let i = 0; i < m; i++) {
      const target = i * ds;
      while (seg < dn - 1 && cum[seg + 1] < target) seg++;
      const p = dense[seg], q = dense[(seg + 1) % dn];
      const l = cum[seg + 1] - cum[seg];
      const f = l > 0 ? (target - cum[seg]) / l : 0;
      tx[i] = p.x + (q.x - p.x) * f;
      tz[i] = p.z + (q.z - p.z) * f;
    }
    tx[m] = tx[0];
    tz[m] = tz[0];
    for (let i = 0; i < m; i++) {
      const a = (i - 1 + m) % m, b = (i + 1) % m;
      const ex = tx[b] - tx[a], ez = tz[b] - tz[a];
      const l = Math.hypot(ex, ez) || 1;
      dx[i] = ex / l;
      dz[i] = ez / l;
    }
    dx[m] = dx[0];
    dz[m] = dz[0];
  }

  const wrapS = (s: number): number => ((s % length) + length) % length;

  function sample(s: number): { pos: Vec2; tangent: Vec2 } {
    const w = wrapS(s) / ds;
    const i = Math.min(Math.floor(w), m - 1);
    const f = w - i;
    let ux = dx[i] + (dx[i + 1] - dx[i]) * f;
    let uz = dz[i] + (dz[i + 1] - dz[i]) * f;
    const l = Math.hypot(ux, uz) || 1;
    ux /= l;
    uz /= l;
    return {
      pos: { x: tx[i] + (tx[i + 1] - tx[i]) * f, z: tz[i] + (tz[i + 1] - tz[i]) * f },
      tangent: { x: ux, z: uz },
    };
  }

  const COARSE = 4; // coarse scan stride (table entries)

  function project(p: Vec2): { s: number; lateral: number } {
    // Coarse scan: keep the best few local minima so distant parallel road sections
    // cannot hide the true nearest point.
    let b0 = -1, b1 = -1, b2 = -1;
    let d0 = Infinity, d1 = Infinity, d2 = Infinity;
    for (let i = 0; i < m; i += COARSE) {
      const ex = tx[i] - p.x, ez = tz[i] - p.z;
      const d = ex * ex + ez * ez;
      if (d < d2) {
        if (d < d1) {
          if (d < d0) { b2 = b1; d2 = d1; b1 = b0; d1 = d0; b0 = i; d0 = d; }
          else { b2 = b1; d2 = d1; b1 = i; d1 = d; }
        } else { b2 = i; d2 = d; }
      }
    }
    let bestD = Infinity, bestS = 0, bestLat = 0;
    const cands = [b0, b1, b2];
    for (const c of cands) {
      if (c < 0) continue;
      // Refine over the +-COARSE window by projecting onto each table segment.
      for (let k = -COARSE; k <= COARSE; k++) {
        const i = (((c + k) % m) + m) % m;
        const j = (i + 1) % m;
        const sx = tx[j] - tx[i], sz = tz[j] - tz[i];
        const l2 = sx * sx + sz * sz;
        let f = l2 > 0 ? ((p.x - tx[i]) * sx + (p.z - tz[i]) * sz) / l2 : 0;
        f = f < 0 ? 0 : f > 1 ? 1 : f;
        const qx = tx[i] + sx * f, qz = tz[i] + sz * f;
        const ex = p.x - qx, ez = p.z - qz;
        const d = ex * ex + ez * ez;
        if (d < bestD) {
          bestD = d;
          bestS = (i + f) * ds;
          // Tangent of this segment; left normal = (-tz, tx).
          const tl = Math.sqrt(l2) || 1;
          const ux = sx / tl, uz = sz / tl;
          bestLat = ex * -uz + ez * ux;
        }
      }
    }
    return { s: wrapS(bestS), lateral: bestLat };
  }

  function surfaceAt(p: Vec2): Surface {
    const a = Math.abs(project(p).lateral);
    if (a <= def.width / 2) return 'road';
    if (a <= def.width / 2 + def.offroadWidth) return 'offroad';
    return 'wall';
  }

  function checkpointAt(s: number): number {
    const k = Math.floor(wrapS(s) / (length / def.checkpoints));
    return Math.min(k, def.checkpoints - 1);
  }

  return { def, length, sample, project, surfaceAt, checkpointAt };
}
