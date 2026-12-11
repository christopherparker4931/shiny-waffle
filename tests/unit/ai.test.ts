import { describe, it, expect } from 'vitest';
import { buildTrack } from '../../src/game/track';
import { lavaTemple } from '../../src/game/tracks/lavaTemple';
import { CHARACTERS } from '../../src/game/characters';
import { newRace, stepRace } from '../../src/game/race';
import type { RaceState } from '../../src/game/race';
import { makeAI } from '../../src/game/ai';
import type { InputState } from '../../src/game/types';

const track = buildTrack(lavaTemple);

function simulate() {
  const ais = Array.from({ length: 6 }, (_, i) => makeAI(i + 1, 0.7));
  let r: RaceState = newRace(track, CHARACTERS, 'none'); // no player: all AI
  const off = new Array(6).fill(0);
  const dt = 1 / 60;
  const steps = 180 * 60;
  for (let n = 0; n < steps; n++) {
    const inputs = new Map<string, InputState>();
    r.racers.forEach((x, i) => inputs.set(x.id, ais[i](x, r, track)));
    r = stepRace(r, track, CHARACTERS, inputs, dt);
    if (r.phase !== 'countdown') r.racers.forEach((x, i) => { if (track.surfaceAt(x.kart.pos) !== 'road') off[i]++; });
  }
  return { r, off, steps };
}

describe('makeAI', () => {
  it('is deterministic per seed', () => {
    const a = makeAI(3, 0.7), b = makeAI(3, 0.7);
    const r = newRace(track, CHARACTERS, 'tidecaller');
    expect(a(r.racers[0], r, track)).toEqual(b(r.racers[0], r, track));
  });
  it('6 AI racers all finish 3 laps, stay on the road, and the run is repeatable', () => {
    const one = simulate();
    one.r.racers.forEach((x) => {
      expect(x.lap).toBe(3);
      expect(x.finishTime).toBeDefined();
      expect(x.finishTime!).toBeLessThan(180);
    });
    one.off.forEach((o) => expect(o / one.steps).toBeLessThan(0.1));
    const two = simulate();
    expect(two.r.racers.map((x) => x.finishTime)).toEqual(one.r.racers.map((x) => x.finishTime));
    // eslint-disable-next-line no-console
    console.log('AI finish times', one.r.racers.map((x) => x.finishTime!.toFixed(1)), 'lap times', one.r.racers.map((x) => x.lapTimes.map((t) => t.toFixed(1)).join('/')), 'off%', one.off.map((o) => ((100 * o) / one.steps).toFixed(2)));
  });
});
