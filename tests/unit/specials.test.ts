import { describe, it, expect } from 'vitest';
import { buildTrack } from '../../src/game/track';
import { lavaTemple } from '../../src/game/tracks/lavaTemple';
import { CHARACTERS } from '../../src/game/characters';
import { newRace, stepRace } from '../../src/game/race';
import type { RaceState } from '../../src/game/race';
import { SPECIALS, tryActivate } from '../../src/game/specials';
import type { SpecialState } from '../../src/game/specials';
import type { InputState } from '../../src/game/types';

const track = buildTrack(lavaTemple);
const idle: InputState = { steer: 0, brake: false, drift: false, special: false };
const empty = (): SpecialState => ({ meter: 0, active: 0, trail: [] });

function racing(): RaceState {
  let r = newRace(track, CHARACTERS, 'tidecaller');
  r = { ...r, phase: 'racing', countdown: 0 };
  return r;
}
/** Put racers 0 and 1 on the straight, with room around them. */
function setup(r: RaceState, patch: (_x: RaceState['racers'][number], i: number) => Partial<RaceState['racers'][number]>): RaceState {
  return { ...r, racers: r.racers.map((_x, i) => ({ ..._x, ...patch(_x, i) })) };
}
function at(x: number, z: number, speed = 0, heading = Math.PI / 2) {
  return { kart: { pos: { x, z }, heading, speed, drifting: false, driftDir: 0 as const, driftCharge: 0, boostTime: 0, immuneTime: 0, wallCooldown: 0 } };
}
// r0 emberVale (sparkTrail), r1 tidecaller (waveSurge), r2 ironMantis (ram)
const parked = (i: number) => at(-100 + i * 0, -60 - i * 20); // far from track centre but well off... overridden per test

describe('specials meter', () => {
  it('fills 0.25/s while drifting and caps at 1', () => {
    let r = racing();
    r = setup(r, (_x, i) => (i === 0 ? { ...at(-100, 0, 25), kart: { ...at(-100, 0, 25).kart, drifting: true, driftDir: 1 as const } } : at(-100 + i * 0, 0 + 0)));
    const inputs = new Map<string, InputState>([['r0', { steer: 0.5, brake: false, drift: true, special: false }]]);
    for (let i = 0; i < 60; i++) r = stepRace(r, track, CHARACTERS, inputs, 1 / 60);
    expect(r.racers[0].special.meter).toBeCloseTo(SPECIALS.meterPerDriftSecond, 1);
    for (let i = 0; i < 60 * 8; i++) r = stepRace(r, track, CHARACTERS, inputs, 1 / 60);
    expect(r.racers[0].special.meter).toBe(1);
  });
  it('does not fill when not drifting', () => {
    let r = racing();
    for (let i = 0; i < 30; i++) r = stepRace(r, track, CHARACTERS, new Map(), 1 / 60);
    expect(r.racers.every((x) => x.special.meter === 0)).toBe(true);
  });
  it('tryActivate needs a full meter', () => {
    const s = { ...empty(), meter: 0.99 };
    expect(tryActivate(s, 'ram')).toEqual(s);
    const a = tryActivate({ ...empty(), meter: 1 }, 'ram');
    expect(a.meter).toBe(0);
    expect(a.active).toBe(SPECIALS.ram.duration);
    expect(tryActivate({ ...empty(), meter: 1 }, 'sparkTrail').active).toBe(SPECIALS.sparkTrail.duration);
    expect(tryActivate({ ...empty(), meter: 1 }, 'waveSurge').active).toBe(SPECIALS.waveSurge.duration);
  });
});

describe('sparkTrail', () => {
  it('drops points while active and slows other karts inside it', () => {
    let r = racing();
    // r0 (emberVale) drives the straight with sparkTrail active; r5 sits just ahead on the same line.
    r = setup(r, (_x, i) => {
      if (i === 0) return { ...at(-100, 0, 20), special: { meter: 0, active: 3, trail: [] } };
      if (i === 1) return at(-60 + 20 * i, 0, 0);
      return at(-60 + 20 * i, 0, 0);
    });
    const inputs = new Map<string, InputState>();
    for (let i = 0; i < 60; i++) r = stepRace(r, track, CHARACTERS, inputs, 1 / 60);
    expect(r.racers[0].special.trail.length).toBeGreaterThanOrEqual(8);
    // Place a victim on a live trail point at full speed.
    const pt = r.racers[0].special.trail[0].pos;
    r = setup(r, (_x, i) => (i === 5 ? { ...at(pt.x, pt.z, 28), special: empty() } : {}));
    r = stepRace(r, track, CHARACTERS, new Map(), 1 / 60);
    const maxSpeed = 28 * (0.85 + 0.06 * 3);
    expect(r.racers[5].kart.speed).toBeLessThanOrEqual(maxSpeed * SPECIALS.sparkTrail.slow + 1e-6);
  });
  it('trail points expire', () => {
    let r = racing();
    r = setup(r, (_x, i) => (i === 0 ? { ...at(-100, 0, 20), special: { meter: 0, active: 0.3, trail: [{ pos: { x: -100, z: 0 }, age: 2.95 }] } } : {}));
    for (let i = 0; i < 20; i++) r = stepRace(r, track, CHARACTERS, new Map(), 1 / 60);
    expect(r.racers[0].special.trail.every((p) => p.age < SPECIALS.sparkTrail.duration)).toBe(true);
  });
});

describe('ram and waveSurge', () => {
  it('ram bumps the lighter kart further than the heavier one', () => {
    let r = racing();
    // r2 = ironMantis (ram, weight 5). victims: r3 emberVale (w3)? use r1 tidecaller (w2) and r4 ironMantis II (w5)
    const base = (i: number) => at(-100 + i * 0, 0);
    r = setup(r, (_x, i) => {
      if (i === 2) return { ...at(-100, 0, 20), special: { meter: 0, active: 1, trail: [] } };
      if (i === 4) return at(-100 + 0, 1.0, 20); // lighter (tidecaller w2), left of user, touching
      if (i === 1) return at(-100, -1.0, 20); // heavier (ironMantis w5), touching on the other side
      return at(-60 + 20 * i, 0, 0);
    });
    void base;
    const light0 = r.racers[4].kart.pos, heavy0 = r.racers[1].kart.pos;
    r = stepRace(r, track, CHARACTERS, new Map(), 1 / 60);
    const dl = Math.abs(r.racers[4].kart.pos.z - light0.z);
    const dh = Math.abs(r.racers[1].kart.pos.z - heavy0.z);
    expect(dl).toBeGreaterThan(dh);
    expect(r.racers[2].kart.speed).toBeGreaterThan(18);
  });
  it('waveSurge boosts the user and pushes nearby karts away', () => {
    let r = racing();
    r = setup(r, (_x, i) => {
      if (i === 5) return { ...at(-100, 0, 20), special: { meter: 1, active: 0, trail: [] } };
      if (i === 0) return at(-100, 3, 20);
      return at(-60 + 20 * i, 0, 0);
    });
    const inputs = new Map<string, InputState>([['r5', { ...idle, special: true }]]);
    r = stepRace(r, track, CHARACTERS, inputs, 1 / 60);
    expect(r.racers[5].special.meter).toBe(0);
    expect(r.racers[5].kart.boostTime).toBeGreaterThan(SPECIALS.waveSurge.duration - 0.1);
    expect(r.racers[0].kart.pos.z).toBeGreaterThan(3); // pushed away (+z side)
  });
});

describe('kart bumps', () => {
  it('separates overlapping karts, lighter moves more, no speed gain', () => {
    let r = racing();
    r = setup(r, (_x, i) => {
      if (i === 4) return at(-100, 0.2, 10); // w2
      if (i === 2) return at(-100, -0.2, 10); // w5
      return at(-60 + 20 * i, 0, 0);
    });
    const a0 = r.racers[4].kart.pos, b0 = r.racers[2].kart.pos;
    r = stepRace(r, track, CHARACTERS, new Map(), 1 / 60);
    const a = r.racers[4].kart, b = r.racers[2].kart;
    expect(Math.hypot(a.pos.x - b.pos.x, a.pos.z - b.pos.z)).toBeGreaterThanOrEqual(1.2 - 1e-6);
    expect(Math.abs(a.pos.z - a0.z)).toBeGreaterThan(Math.abs(b.pos.z - b0.z));
    expect(a.speed).toBeLessThanOrEqual(10.2);
  });
  it('does not move karts during the countdown', () => {
    const r0 = newRace(track, CHARACTERS, 'tidecaller');
    const inputs = new Map(r0.racers.map((x) => [x.id, { ...idle, steer: 1 }] as [string, InputState]));
    const r1 = stepRace(r0, track, CHARACTERS, inputs, 1 / 60);
    expect(r1.racers.map((x) => x.kart.pos)).toEqual(r0.racers.map((x) => x.kart.pos));
    expect(r1.countdown).toBeLessThan(3);
  });
});
void parked;
