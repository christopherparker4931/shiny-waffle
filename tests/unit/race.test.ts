import { describe, it, expect } from 'vitest';
import { buildTrack } from '../../src/game/track';
import { lavaTemple } from '../../src/game/tracks/lavaTemple';
import { CHARACTERS } from '../../src/game/characters';
import { newRace, updateRaceProgress, positions } from '../../src/game/race';
import type { RaceState } from '../../src/game/race';

const track = buildTrack(lavaTemple);

function started(): RaceState {
  let r = newRace(track, CHARACTERS, 'tidecaller');
  r = updateRaceProgress(r, track, 3);
  return r;
}
function place(r: RaceState, idx: number, s: number): RaceState {
  const pos = track.sample(s).pos;
  return {
    ...r,
    racers: r.racers.map((x, i) => (i === idx ? { ...x, kart: { ...x.kart, pos } } : x)),
  };
}
/** Visit the middle of each checkpoint for racer idx, in the given order. */
function visit(r: RaceState, idx: number, cps: number[], dt = 1): RaceState {
  const w = track.length / lavaTemple.checkpoints;
  for (const c of cps) {
    r = place(r, idx, (c + 0.5) * w);
    r = updateRaceProgress(r, track, dt);
  }
  return r;
}
const lapOrder = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 0];

describe('newRace', () => {
  it('builds 6 racers on a grid with the player in the back row', () => {
    const r = newRace(track, CHARACTERS, 'ironMantis');
    expect(r.phase).toBe('countdown');
    expect(r.countdown).toBe(3);
    expect(r.racers.map((x) => x.id)).toEqual(['r0', 'r1', 'r2', 'r3', 'r4', 'r5']);
    const names = r.racers.map((x) => x.name);
    expect(new Set(names).size).toBe(6);
    expect(names).toContain('Ember Vale II');
    const player = r.racers.filter((x) => x.isPlayer);
    expect(player).toHaveLength(1);
    expect(player[0].name).toBe('Iron Mantis');
    expect(['r4', 'r5']).toContain(player[0].id);
    for (const x of r.racers) {
      const p = track.project(x.kart.pos);
      expect(p.s).toBeGreaterThan(track.length - 30);
      expect(Math.abs(Math.abs(p.lateral) - 3)).toBeLessThan(0.3);
      expect(x.lap).toBe(0);
    }
  });
});

describe('countdown', () => {
  it('goes 3 to 0 in 3 s then races', () => {
    let r = newRace(track, CHARACTERS, 'emberVale');
    r = updateRaceProgress(r, track, 1);
    expect(r.phase).toBe('countdown');
    expect(r.countdown).toBeCloseTo(2);
    r = updateRaceProgress(r, track, 1.5);
    expect(r.phase).toBe('countdown');
    r = updateRaceProgress(r, track, 0.5);
    expect(r.phase).toBe('racing');
    expect(r.time).toBe(0);
    r = updateRaceProgress(r, track, 0.25);
    expect(r.time).toBeCloseTo(0.25);
  });
});

describe('laps', () => {
  it('does not count the initial start-line crossing', () => {
    let r = started();
    r = visit(r, 0, [0, 1]);
    expect(r.racers[0].lap).toBe(0);
  });

  it('counts a lap after checkpoints in order, with a lap time', () => {
    let r = started();
    r = visit(r, 5, lapOrder, 10);
    expect(r.racers[5].lap).toBe(1);
    expect(r.racers[5].lapTimes).toEqual([120]);
  });

  it('ignores backwards crossing and skipped checkpoints', () => {
    let r = started();
    r = visit(r, 5, [1, 2, 11, 0]);
    expect(r.racers[5].lap).toBe(0);
    r = started();
    r = visit(r, 5, [11, 10, 11, 0, 11, 0]);
    expect(r.racers[5].lap).toBe(0);
  });

  it('finishes after 3 laps and ends the race when the player finishes', () => {
    let r = started();
    for (let lap = 0; lap < 3; lap++) {
      expect(r.phase).toBe('racing');
      r = visit(r, 5, lapOrder, 1);
    }
    const p = r.racers[5];
    expect(p.isPlayer).toBe(true);
    expect(p.lap).toBe(3);
    expect(p.finishTime).toBeDefined();
    expect(p.lapTimes).toHaveLength(3);
    expect(r.phase).toBe('finished');
    // No further lap progress once finished.
    const again = visit(r, 5, lapOrder, 1);
    expect(again.racers[5].lap).toBe(3);
    expect(again.racers[5].finishTime).toBe(p.finishTime);
  });

  it('does not mutate its input', () => {
    const r = started();
    const snap = JSON.stringify(r);
    updateRaceProgress(place(r, 0, 100), track, 1);
    expect(JSON.stringify(r)).toBe(snap);
  });
});

describe('positions', () => {
  it('ranks by lap, checkpoints, then distance to next checkpoint', () => {
    let r = started();
    r = visit(r, 3, [1, 2, 3, 4]); // r3: 4 checkpoints
    r = visit(r, 1, [1, 2]); // r1: 2 checkpoints
    r = visit(r, 0, lapOrder); // r0: a full lap
    const w = track.length / lavaTemple.checkpoints;
    // r2 and r4 both at checkpoint 1 so far; r4 is nearer to checkpoint 2.
    r = visit(r, 2, [1]);
    r = visit(r, 4, [1]);
    r = place(r, 2, 1.1 * w);
    r = place(r, 4, 1.9 * w);
    const order = positions(r, track);
    expect(order.slice(0, 3)).toEqual(['r0', 'r3', 'r1']);
    expect(order.indexOf('r4')).toBeLessThan(order.indexOf('r2'));
    expect(order).toHaveLength(6);
  });

  it('puts finished racers first by finish time', () => {
    let r = started();
    r = visit(r, 2, [...lapOrder, ...lapOrder, ...lapOrder], 1);
    r = visit(r, 0, [...lapOrder, ...lapOrder, ...lapOrder], 1);
    const order = positions(r, track);
    expect(order[0]).toBe('r2');
    expect(order[1]).toBe('r0');
  });
});

describe('after the player finishes', () => {
  it('keeps scoring racers without a finishTime', () => {
    let r = started();
    r = { ...r, racers: r.racers.map((x) => ({ ...x, lap: 2, nextCheckpoint: 0, lapTimes: [10, 10] })) };
    const pi = r.racers.findIndex((x) => x.isPlayer);
    r = visit(r, pi, [0]);
    expect(r.phase).toBe('finished');
    const other = pi === 0 ? 1 : 0;
    r = visit(r, other, [0]);
    expect(r.racers[other].finishTime).toBeDefined();
  });
});
