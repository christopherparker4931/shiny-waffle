import { describe, it, expect } from 'vitest';
import { buildTrack } from '../../src/game/track';
import { lavaTemple } from '../../src/game/tracks/lavaTemple';
import type { TrackDef } from '../../src/game/track';
import { KART, newKart, stepKart } from '../../src/game/kart';
import type { KartState } from '../../src/game/kart';
import type { InputState, Stats } from '../../src/game/types';

// Long thin oval: the start sits on a near-straight stretch.
const pts = Array.from({ length: 48 }, (_, i) => {
  const a = (i / 48) * Math.PI * 2;
  return { x: Math.cos(a) * 300, z: Math.sin(a) * 1500 };
});
const def: TrackDef = { name: 'oval', points: pts, width: 14, offroadWidth: 6, checkpoints: 12, startIndex: 0 };
const track = buildTrack(def);
// Very wide variant so sustained circling in drift tests stays on the road.
const wide = buildTrack({ ...def, width: 300, offroadWidth: 50 });
const stats: Stats = { speed: 3, accel: 3, grip: 3, weight: 3 };
const maxSpeed = KART.baseMaxSpeed * (0.85 + 0.06 * 3);
const DT = 1 / 60;
const idle: InputState = { steer: 0, brake: false, drift: false, special: false };

function startKart(): KartState {
  const s = track.sample(0);
  return newKart(s.pos, Math.atan2(s.tangent.x, s.tangent.z));
}
function run(k: KartState, input: InputState, secs: number, t = track): KartState {
  for (let i = 0; i < Math.round(secs / DT); i++) k = stepKart(k, input, stats, t, DT);
  return k;
}

describe('stepKart', () => {
  it('reaches 95% of max within 6 s and never exceeds it', () => {
    let k = startKart();
    let peak = 0;
    for (let i = 0; i < 360; i++) {
      k = stepKart(k, idle, stats, track, DT);
      peak = Math.max(peak, k.speed);
    }
    expect(k.speed).toBeGreaterThanOrEqual(0.95 * maxSpeed);
    expect(peak).toBeLessThanOrEqual(maxSpeed + 1e-9);
  });

  it('steer +1 increases heading', () => {
    const k0 = run(startKart(), idle, 2);
    const k1 = run(k0, { ...idle, steer: 1 }, 0.5);
    expect(k1.heading).toBeGreaterThan(k0.heading);
  });

  it('settles at or below the offroad multiplier on offroad', () => {
    const s = track.sample(0);
    const left = { x: -s.tangent.z, z: s.tangent.x };
    const pos = { x: s.pos.x + left.x * 8.5, z: s.pos.z + left.z * 8.5 };
    expect(track.surfaceAt(pos)).toBe('offroad');
    let k = newKart(pos, Math.atan2(s.tangent.x, s.tangent.z));
    k = { ...k, speed: maxSpeed };
    for (let i = 0; i < 60 * 3; i++) {
      k = stepKart(k, idle, stats, track, DT);
      if (track.surfaceAt(k.pos) === 'road') break; // drifted back; keep test honest
    }
    expect(k.speed).toBeLessThanOrEqual(KART.offroadMultiplier * maxSpeed + 1e-6);
  });

  // Updated for the soft-wall rule (spec 8.3): a hit costs x0.75 once (not x0.5 on every contact),
  // turns the heading along the wall, and starts a cooldown before another loss can apply.
  it('bounces softly off a wall: pushed back, heading along the wall, one x0.75 loss, then a cooldown', () => {
    const s = track.sample(0);
    const left = { x: -s.tangent.z, z: s.tangent.x };
    // Aim the kart straight at the left wall from the road edge.
    const pos = { x: s.pos.x + left.x * 9.5, z: s.pos.z + left.z * 9.5 };
    let k = newKart(pos, Math.atan2(left.x, left.z) + 0.05); // just forward of square-on
    k = { ...k, speed: maxSpeed };
    let hit = false;
    for (let i = 0; i < 120; i++) {
      const before = k;
      k = stepKart(k, idle, stats, track, DT);
      expect(track.surfaceAt(k.pos)).not.toBe('wall');
      if (k.speed < before.speed * 0.8) {
        hit = true;
        expect(k.speed).toBeGreaterThan(before.speed * 0.7);
        expect(k.wallCooldown).toBeCloseTo(0.3);
        // Heading now runs along the track (forward, the tangent nearest the old heading).
        const t = track.sample(track.project(k.pos).s).tangent;
        const fwd = Math.sin(k.heading) * t.x + Math.cos(k.heading) * t.z;
        expect(fwd).toBeGreaterThan(0.999);
        break;
      }
    }
    expect(hit).toBe(true);
  });

  it('a second wall contact inside the cooldown costs no speed', () => {
    const s = track.sample(0);
    const left = { x: -s.tangent.z, z: s.tangent.x };
    const pos = { x: s.pos.x + left.x * 12.4, z: s.pos.z + left.z * 12.4 };
    const k0 = { ...newKart(pos, Math.atan2(left.x, left.z)), speed: 10, wallCooldown: 0.2 };
    const k1 = stepKart(k0, idle, stats, track, DT);
    expect(track.surfaceAt(k1.pos)).not.toBe('wall');
    expect(k1.speed).toBeGreaterThan(9.9);
    expect(k1.wallCooldown).toBeCloseTo(0.2 - DT);
  });

  it('is pure with the wall cooldown (input kart unchanged, cooldown counts down)', () => {
    const k = { ...startKart(), wallCooldown: 0.25 };
    const snap = JSON.stringify(k);
    const out = stepKart(k, idle, stats, track, DT);
    expect(JSON.stringify(k)).toBe(snap);
    expect(out.wallCooldown).toBeCloseTo(0.25 - DT);
  });

  describe('scraping the outside wall of the Lava Temple straight at full throttle', () => {
    // The wall borders the offroad band, so the fastest a wall-scraping kart can go is the
    // offroad cap (0.5 x max). "Keeps >= 60% of max speed" is measured against that cap.
    const lavaT = buildTrack(lavaTemple);
    const wallCap = KART.offroadMultiplier * maxSpeed;
    for (const v0 of [14, maxSpeed]) {
      for (const deg of [5, 20, 45]) {
        it(`${deg} deg at ${v0.toFixed(0)} m/s keeps >= 60% over 3 s and never ends in the wall`, () => {
          const c = lavaT.sample(10);
          const right = { x: c.tangent.z, z: -c.tangent.x };
          const pos = { x: c.pos.x + right.x * 10, z: c.pos.z + right.z * 10 }; // in the offroad band, 3 m from the wall
          let k = { ...newKart(pos, Math.atan2(c.tangent.x, c.tangent.z) + (deg * Math.PI) / 180), speed: v0 };
          let touched = false;
          let min = Infinity;
          for (let i = 0; i < 180; i++) {
            k = stepKart(k, idle, stats, lavaT, DT);
            expect(lavaT.surfaceAt(k.pos)).not.toBe('wall');
            if (lavaT.project(k.pos).lateral < -12.4) touched = true;
            if (touched) min = Math.min(min, k.speed);
          }
          expect(touched).toBe(true);
          expect(min).toBeGreaterThanOrEqual(0.6 * wallCap);
          expect(k.speed).toBeGreaterThanOrEqual(0.75 * wallCap);
        });
      }
    }
  });

  it('boosts after a 1.3 s drift and may exceed max speed', () => {
    let k = run(startKart(), idle, 4, wide);
    const drifting = { steer: 1, brake: false, drift: true, special: false };
    k = run(k, drifting, 1.3, wide);
    expect(k.drifting).toBe(true);
    expect(k.driftDir).toBe(1);
    k = stepKart(k, { ...drifting, drift: false }, stats, wide, DT);
    expect(k.drifting).toBe(false);
    expect(k.boostTime).toBe(0.9);
    k = run(k, idle, 0.3, wide);
    expect(k.speed).toBeGreaterThan(maxSpeed);
  });

  it('gives exactly the level-2 boost time on release', () => {
    let k = run(startKart(), idle, 4, wide);
    const drifting = { steer: 1, brake: false, drift: true, special: false };
    k = run(k, drifting, 1.3, wide);
    const before = k.boostTime;
    expect(before).toBe(0);
    // Release with dt chosen so countdown within the same step is observable.
    const released = stepKart(k, { ...drifting, drift: false }, stats, wide, 0);
    expect(released.boostTime).toBe(KART.boostTimes[1]);
  });

  it('gives no boost for a 0.3 s drift', () => {
    let k = run(startKart(), idle, 4, wide);
    const drifting = { steer: 1, brake: false, drift: true, special: false };
    k = run(k, drifting, 0.3, wide);
    k = stepKart(k, { ...drifting, drift: false }, stats, wide, DT);
    expect(k.boostTime).toBe(0);
  });

  it('brake slows and reverses slowly', () => {
    let k = run(startKart(), idle, 4, wide);
    k = run(k, { ...idle, brake: true }, 8);
    expect(k.speed).toBeLessThan(0);
    expect(k.speed).toBeGreaterThanOrEqual(-0.25 * maxSpeed - 1e-9);
  });

  it('counts immuneTime down and is pure', () => {
    const k = { ...startKart(), immuneTime: 1 };
    const frozen = JSON.parse(JSON.stringify(k));
    Object.freeze(k);
    Object.freeze(k.pos);
    const out = stepKart(k, { ...idle, steer: 0.5, drift: true }, stats, wide, DT);
    expect(k).toEqual(frozen);
    expect(out).not.toBe(k);
    expect(out.immuneTime).toBeCloseTo(1 - DT);
  });
});

describe('drifting on Lava Temple', () => {
  const lava = buildTrack(lavaTemple);

  function kartAt(s: number, lateral = 0): KartState {
    const c = lava.sample(s);
    const pos = { x: c.pos.x - c.tangent.z * lateral, z: c.pos.z + c.tangent.x * lateral };
    return { ...newKart(pos, Math.atan2(c.tangent.x, c.tangent.z)), speed: maxSpeed };
  }

  it('a fixed mild counter-steer drift holds the s~780 sweeper (road only), then boosts', () => {
    // Open-loop: no controller. Start the left drift with steer -0.3, then hold counter-steer +0.75
    // for 1.4 s. Only the 0.2..1.0 yaw-factor mapping is wide enough for the ~0.45-0.6 rad/s sweeper.
    let k = kartAt(780);
    let allRoad = true;
    for (let i = 0; i < 84; i++) {
      const steer = i === 0 ? -0.3 : 0.75;
      k = stepKart(k, { steer, brake: false, drift: true, special: false }, stats, lava, DT);
      if (lava.surfaceAt(k.pos) !== 'road') allRoad = false;
    }
    expect(k.drifting).toBe(true);
    expect(k.driftDir).toBe(-1);
    expect(allRoad).toBe(true);
    const rel = stepKart(k, { steer: 0, brake: false, drift: false, special: false }, stats, lava, 0);
    expect(rel.boostTime).toBe(0.9);
  });

  it('can brake through the s~305 hairpin without hitting a wall', () => {
    let k = kartAt(285);
    k = { ...k, speed: 14 };
    let wall = false;
    for (let i = 0; i < 60 * 5; i++) {
      const p = lava.project(k.pos);
      const c = lava.sample(p.s + 6);
      let he = Math.atan2(c.tangent.x, c.tangent.z) - k.heading;
      he = Math.atan2(Math.sin(he), Math.cos(he));
      const steer = Math.max(-1, Math.min(1, he * 2 + p.lateral * 0.1));
      k = stepKart(k, { steer, brake: k.speed > 14, drift: false, special: false }, stats, lava, DT);
      if (lava.surfaceAt(k.pos) === 'wall') wall = true;
    }
    expect(wall).toBe(false);
  });
});
