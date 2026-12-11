import type { Character } from './characters';
import type { KartState } from './kart';
import { newKart } from './kart';
import type { Track } from './track';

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
}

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
    };
  });
  return { phase: 'countdown', time: 0, countdown: 3, racers, laps: 3 };
}

export function updateRaceProgress(r: RaceState, track: Track, dt: number): RaceState {
  if (r.phase === 'finished') return r;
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
  const phase: Phase = player && player.finishTime !== undefined ? 'finished' : 'racing';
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
