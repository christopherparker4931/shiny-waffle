import type { Controller } from './race';
import type { InputState } from './types';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const wrapAngle = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

export function makeAI(seed: number, skill: number): Controller {
  const rnd = mulberry32(seed * 7919 + 13);
  const sk = clamp(skill, 0, 1);
  const baseOffset = (rnd() * 2 - 1) * 3 * (0.5 + 0.5 * (1 - sk) + 0.3);
  const offset0 = clamp(baseOffset, -3, 3);
  let noise = 0; // slowly wandering steering error
  let noiseTarget = 0;
  let noiseTimer = 0;
  let driftHold = 0;

  return (racer, _race, track) => {
    const dt = 1 / 60;
    const k = racer.kart;
    const p = track.project(k.pos);
    const speed = Math.max(0, k.speed);
    const look = 12 + 8 * clamp(speed / 30, 0, 1);

    // Wandering error, scaled by (1 - skill).
    noiseTimer -= dt;
    if (noiseTimer <= 0) {
      noiseTimer = 0.5 + rnd();
      noiseTarget = (rnd() * 2 - 1) * (1 - sk) * 0.25;
    }
    noise += (noiseTarget - noise) * 0.05;

    const c = track.sample(p.s + look);
    const off = clamp(offset0 + noise * 6, -3, 3);
    const tx = c.pos.x - c.tangent.z * off;
    const tz = c.pos.z + c.tangent.x * off;
    const desired = Math.atan2(tx - k.pos.x, tz - k.pos.z);
    const diff = wrapAngle(desired - k.heading);
    let steer = clamp(diff * 2.2 + noise * 0.3, -1, 1);

    // Turn sharpness ahead: heading change over the next stretch.
    const t0 = track.sample(p.s + 4).tangent;
    const t1 = track.sample(p.s + 10 + speed * 1.0).tangent;
    const turn = wrapAngle(Math.atan2(t1.x, t1.z) - Math.atan2(t0.x, t0.z));
    const sharp = Math.abs(turn);

    const brake = sharp > 1.1 && speed > 14 + 6 * sk;

    // Drift in tight turns when safe (on the road, not nearly off the edge).
    const safe = Math.abs(p.lateral) < track.def.width / 2 - 3;
    let drift = false;
    if (k.drifting) {
      driftHold -= dt;
      drift = (sharp > 0.25 || Math.abs(diff) > 0.2) && Math.sign(steer || turn) === k.driftDir && safe;
      if (driftHold > 0 && safe) drift = true;
    } else if (sharp > 0.45 && safe && speed > 12 && !brake) {
      drift = true;
      driftHold = 0.3;
      steer = Math.sign(turn) * Math.max(Math.abs(steer), 0.6);
    }

    const special = k.speed > 5 && racer.special.meter === 1 && rnd() < 0.02;
    const out: InputState = { steer, brake, drift, special };
    return out;
  };
}
