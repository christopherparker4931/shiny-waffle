import type { Character } from './characters';
import type { KartState } from './kart';
import { newKart, stepKart, wallContact, KART } from './kart';
import type { Track } from './track';
import type { InputState, Stats, Vec2 } from './types';
import { SPECIALS, TRAIL_INTERVAL, chargeMeter, newSpecialState, tryActivate } from './specials';
import type { SpecialState } from './specials';

export type Phase = 'countdown' | 'racing' | 'finished';

export interface Racer {
  id: string;
  name: string;
  characterId: string;
  isPlayer: boolean;
  kart: KartState;
  lap: number;
  nextCheckpoint: number;
  lapTimes: number[];
  finishTime?: number;
  special: SpecialState;
}

export interface Controller { (racer: Racer, race: RaceState, track: Track): InputState }

export interface RaceState {
  phase: Phase;
  time: number;
  countdown: number;
  racers: Racer[];
  laps: 3;
}

const ROW_GAP = 8;
const COL_OFFSET = 3;

export function newRace(track: Track, chars: Character[], playerCharId: string): RaceState {
  const entries: { c: Character; name: string; isPlayer: boolean }[] = [
    ...chars.map((c) => ({ c, name: c.name, isPlayer: c.id === playerCharId })),
    ...chars.map((c) => ({ c, name: `${c.name} II`, isPlayer: false })),
  ];
  const pi = entries.findIndex((e) => e.isPlayer);
  if (pi >= 0 && pi !== entries.length - 1) {
    const last = entries.length - 1;
    [entries[pi], entries[last]] = [entries[last], entries[pi]];
  }
  const racers = entries.map((e, i): Racer => {
    const row = Math.floor(i / 2);
    const col = i % 2;
    const s = -ROW_GAP * (row + 1);
    const { pos, tangent } = track.sample(s);
    const lat = col === 0 ? COL_OFFSET : -COL_OFFSET; // + = left of travel
    const p = { x: pos.x - tangent.z * lat, z: pos.z + tangent.x * lat };
    return {
      id: `r${i}`,
      name: e.name,
      characterId: e.c.id,
      isPlayer: e.isPlayer,
      kart: newKart(p, Math.atan2(tangent.x, tangent.z)),
      lap: 0,
      nextCheckpoint: 1,
      lapTimes: [],
      special: newSpecialState(),
    };
  });
  return { phase: 'countdown', time: 0, countdown: 3, racers, laps: 3 };
}

export function updateRaceProgress(r: RaceState, track: Track, dt: number): RaceState {
  if (r.phase === 'finished' && r.racers.every((x) => x.finishTime !== undefined)) return r;
  if (r.phase === 'countdown') {
    let countdown = r.countdown - dt;
    if (countdown <= 1e-9) return { ...r, countdown: 0, phase: 'racing', time: 0 };
    return { ...r, countdown };
  }
  const time = r.time + dt;
  const n = track.def.checkpoints;
  const racers = r.racers.map((x): Racer => {
    if (x.finishTime !== undefined) return x;
    const cp = track.checkpointAt(track.project(x.kart.pos).s);
    if (cp !== x.nextCheckpoint) return x;
    const next = (cp + 1) % n;
    if (cp !== 0) return { ...x, nextCheckpoint: next };
    const done = x.lapTimes.reduce((a, b) => a + b, 0);
    const lap = x.lap + 1;
    const out: Racer = { ...x, lap, nextCheckpoint: next, lapTimes: [...x.lapTimes, time - done] };
    if (lap >= r.laps) out.finishTime = time;
    return out;
  });
  const player = racers.find((x) => x.isPlayer);
  const phase: Phase = r.phase === 'finished' || (player && player.finishTime !== undefined) ? 'finished' : 'racing';
  return { ...r, time, racers, phase };
}

export function positions(r: RaceState, track: Track): string[] {
  const n = track.def.checkpoints;
  const cpLen = track.length / n;
  const key = (x: Racer) => {
    const passed = (x.nextCheckpoint - 1 + n) % n;
    const s = track.project(x.kart.pos).s;
    const target = x.nextCheckpoint * cpLen;
    const dist = (((target - s) % track.length) + track.length) % track.length;
    return { passed, dist };
  };
  const sorted = [...r.racers].sort((a, b) => {
    const fa = a.finishTime !== undefined, fb = b.finishTime !== undefined;
    if (fa && fb) return a.finishTime! - b.finishTime!;
    if (fa) return -1;
    if (fb) return 1;
    if (a.lap !== b.lap) return b.lap - a.lap;
    const ka = key(a), kb = key(b);
    if (ka.passed !== kb.passed) return kb.passed - ka.passed;
    return ka.dist - kb.dist;
  });
  return sorted.map((x) => x.id);
}

const BUMP_RADIUS = 1.2;
const RUBBER_GAP = 0.15;
const IDLE: InputState = { steer: 0, brake: false, drift: false, special: false };
const speedFactor = (stat: number): number => 0.85 + 0.06 * stat;

/** Lap count plus fraction of the lap. */
function progressOf(x: Racer, track: Track): number {
  let frac = track.project(x.kart.pos).s / track.length;
  if (x.lap === 0 && x.nextCheckpoint === 1 && frac > 0.5) frac -= 1; // still behind the line
  return x.lap + frac;
}

/**
 * Displaced karts (bumps, rams, wave pushes) follow the same soft-wall rule as driving: back inside
 * the offroad edge with the heading turned along the wall. No extra speed loss here, so pushes can
 * never stack repeated losses.
 */
function clampWall(kart: KartState, pos: Vec2, track: Track): KartState {
  const hit = wallContact(pos, kart.heading, track);
  return hit ? { ...kart, pos: hit.pos, heading: hit.heading } : { ...kart, pos };
}

function displace(x: Racer, dx: number, dz: number, track: Track): Racer {
  return { ...x, kart: clampWall(x.kart, { x: x.kart.pos.x + dx, z: x.kart.pos.z + dz }, track) };
}

export function stepRace(
  r: RaceState,
  track: Track,
  chars: Character[],
  inputs: Map<string, InputState>,
  dt: number,
): RaceState {
  if (r.phase === 'countdown') return updateRaceProgress(r, track, dt);
  const charOf = (x: Racer): Character => chars.find((c) => c.id === x.characterId)!;
  const player = r.racers.find((x) => x.isPlayer);
  const playerProg = player ? progressOf(player, track) : 0;

  // 1. Activate specials.
  let racers = r.racers.map((x): Racer => {
    const inp = inputs.get(x.id) ?? IDLE;
    if (!inp.special || x.special.meter !== 1) return x;
    const ch = charOf(x);
    const special = tryActivate(x.special, ch.special);
    let kart = x.kart;
    if (ch.special === 'waveSurge') kart = { ...kart, boostTime: Math.max(kart.boostTime, SPECIALS.waveSurge.duration) };
    return { ...x, special, kart };
  });

  const pre = racers;

  // 2. Step karts (with rubber-band as a max-speed scale for AI racers).
  racers = racers.map((x): Racer => {
    const inp = inputs.get(x.id) ?? IDLE;
    const stats: Stats = charOf(x).stats;
    let st = stats;
    if (player && !x.isPlayer) {
      const gap = playerProg - progressOf(x, track);
      const m = gap > RUBBER_GAP ? 1.05 : gap < -RUBBER_GAP ? 0.95 : 1;
      if (m !== 1) st = { ...stats, speed: (speedFactor(stats.speed) * m - 0.85) / 0.06 };
    }
    const kart = stepKart(x.kart, inp, st, track, dt);
    let special = chargeMeter(x.special, kart.drifting, dt);
    // Trail upkeep.
    let trail = special.trail.map((t) => ({ pos: t.pos, age: t.age + dt })).filter((t) => t.age < SPECIALS.sparkTrail.duration);
    if (special.active > 0 && charOf(x).special === 'sparkTrail') {
      const last = trail[trail.length - 1];
      if (!last || last.age >= TRAIL_INTERVAL - 1e-9) trail.push({ pos: { ...kart.pos }, age: 0 });
    }
    special = { ...special, trail, active: Math.max(0, special.active - dt) };
    return { ...x, kart, special };
  });

  // 3. Special effects. `pre` = racers after activation (active timers before this step's decrement).
  const stepped = racers;
  const ramHits: [number, string][] = [];
  racers = stepped.map((x, i): Racer => {
    let out = x;
    const w = charOf(x).stats.weight;
    // Other racers' live trail points slow this kart (speed cap).
    const slowed = stepped.some(
      (o, j) =>
        j !== i &&
        o.special.trail.some((t) => Math.hypot(t.pos.x - x.kart.pos.x, t.pos.z - x.kart.pos.z) <= SPECIALS.sparkTrail.radius),
    );
    if (slowed) {
      const cap = KART.baseMaxSpeed * speedFactor(charOf(x).stats.speed) * SPECIALS.sparkTrail.slow;
      if (out.kart.speed > cap) out = { ...out, kart: { ...out.kart, speed: cap } };
    }
    for (let j = 0; j < stepped.length; j++) {
      if (j === i) continue;
      const u = stepped[j];
      const wasActive = pre[j].special.active > 0;
      if (!wasActive) continue;
      const kind = charOf(u).special;
      const dx = x.kart.pos.x - u.kart.pos.x, dz = x.kart.pos.z - u.kart.pos.z;
      const d = Math.hypot(dx, dz);
      const nx = d > 1e-6 ? dx / d : 1, nz = d > 1e-6 ? dz / d : 0;
      if (kind === 'waveSurge' && d <= SPECIALS.waveSurge.radius) {
        const amount = ((SPECIALS.waveSurge.push * dt) / SPECIALS.waveSurge.duration) * (3 / w);
        out = displace(out, nx * amount, nz * amount, track);
      } else if (kind === 'ram' && d <= BUMP_RADIUS && !(pre[j].special.hit ?? []).includes(x.id)) {
        const amount = SPECIALS.ram.bump * (3 / w);
        out = displace(out, nx * amount, nz * amount, track);
        ramHits.push([j, x.id]);
      }
    }
    return out;
  });
  if (ramHits.length) {
    racers = racers.map((x, j) => {
      const ids = ramHits.filter(([u]) => u === j).map(([, id]) => id);
      return ids.length ? { ...x, special: { ...x.special, hit: [...(x.special.hit ?? []), ...ids] } } : x;
    });
  }

  // 4. Kart-kart bumps: separate along the line between centres, lighter moves more.
  const moved = racers.map((x) => ({ ...x.kart.pos }));
  const weights = racers.map((x) => charOf(x).stats.weight);
  for (let i = 0; i < racers.length; i++) {
    for (let j = i + 1; j < racers.length; j++) {
      const dx = moved[j].x - moved[i].x, dz = moved[j].z - moved[i].z;
      const d = Math.hypot(dx, dz);
      if (d >= BUMP_RADIUS) continue;
      const nx = d > 1e-6 ? dx / d : 1, nz = d > 1e-6 ? dz / d : 0;
      const overlap = BUMP_RADIUS - d;
      const wi = weights[i], wj = weights[j];
      const mi = (overlap * wj) / (wi + wj), mj = (overlap * wi) / (wi + wj);
      moved[i] = { x: moved[i].x - nx * mi, z: moved[i].z - nz * mi };
      moved[j] = { x: moved[j].x + nx * mj, z: moved[j].z + nz * mj };
    }
  }
  racers = racers.map((x, i) => {
    const m = moved[i];
    if (m.x === x.kart.pos.x && m.z === x.kart.pos.z) return x;
    return { ...x, kart: clampWall(x.kart, m, track) };
  });

  // 5. Progress.
  return updateRaceProgress({ ...r, racers }, track, dt);
}
