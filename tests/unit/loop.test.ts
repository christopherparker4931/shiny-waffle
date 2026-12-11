import { describe, it, expect } from 'vitest';
import { makeLoop } from '../../src/game/loop';

function setup() {
  const steps: number[] = [];
  let renders = 0;
  const loop = makeLoop((dt) => steps.push(dt), () => { renders++; });
  return { loop, steps, renders: () => renders };
}

describe('makeLoop', () => {
  it('first frame only sets the baseline (renders, no step)', () => {
    const { loop, steps, renders } = setup();
    loop.frame(1000);
    expect(steps).toEqual([]);
    expect(renders()).toBe(1);
  });

  it('one frame of 16.7 ms runs exactly 1 step of 1/60', () => {
    const { loop, steps, renders } = setup();
    loop.frame(1000);
    loop.frame(1016.7);
    expect(steps).toEqual([1 / 60]);
    expect(renders()).toBe(2);
  });

  it('a 3 s frame (tab was hidden) runs exactly 5 steps and no catch-up burst afterwards', () => {
    const { loop, steps } = setup();
    loop.frame(1000);
    loop.frame(4000);
    expect(steps.length).toBe(5);
    for (const dt of steps) expect(dt).toBe(1 / 60);
    loop.frame(4016.7);
    expect(steps.length).toBe(6);
  });

  it('accumulates short frames into whole steps', () => {
    const { loop, steps } = setup();
    loop.frame(0);
    loop.frame(10);
    expect(steps.length).toBe(0);
    loop.frame(20);
    expect(steps.length).toBe(1);
  });

  it('reset() clears the accumulator and the baseline', () => {
    const { loop, steps } = setup();
    loop.frame(0);
    loop.frame(10); // 10 ms banked
    loop.reset();
    loop.frame(5000); // new baseline: no step despite the 4.99 s gap
    expect(steps.length).toBe(0);
    loop.frame(5010); // only 10 ms since reset: still no step
    expect(steps.length).toBe(0);
    loop.frame(5017);
    expect(steps.length).toBe(1);
  });

  it('honours a custom fixed dt', () => {
    const steps: number[] = [];
    const loop = makeLoop((dt) => steps.push(dt), () => {}, 1 / 30);
    loop.frame(0);
    loop.frame(34);
    expect(steps).toEqual([1 / 30]);
  });

  it('passes alpha = leftover / fixedDt to render: 120 Hz alternates 0.5 and ~0 with one step per two frames', () => {
    const steps: number[] = [];
    const alphas: number[] = [];
    const loop = makeLoop((dt) => steps.push(dt), (a) => alphas.push(a));
    const frame = 1000 / 120;
    for (let i = 0; i <= 8; i++) loop.frame(1000 + i * frame);
    expect(alphas[0]).toBe(0); // baseline frame
    const want = [0.5, 0, 0.5, 0, 0.5, 0, 0.5, 0];
    want.forEach((w, i) => expect(alphas[i + 1]).toBeCloseTo(w, 6));
    expect(steps.length).toBe(4);
    for (const a of alphas) {
      expect(a).toBeGreaterThanOrEqual(0);
      expect(a).toBeLessThanOrEqual(1);
    }
  });

  it('90 Hz: alpha runs 2/3, 1/3, 0 while steps go 0, 1, 1', () => {
    const steps: number[] = [];
    const alphas: number[] = [];
    const loop = makeLoop((dt) => steps.push(dt), (a) => alphas.push(a));
    const counts: number[] = [];
    loop.frame(0);
    for (let i = 1; i <= 6; i++) {
      const before = steps.length;
      loop.frame((i * 1000) / 90);
      counts.push(steps.length - before);
    }
    expect(counts).toEqual([0, 1, 1, 0, 1, 1]);
    [2 / 3, 1 / 3, 0, 2 / 3, 1 / 3, 0].forEach((w, i) => expect(alphas[i + 1]).toBeCloseTo(w, 6));
  });

  it('alpha resets to 0 after reset() and after a clamped long frame', () => {
    const alphas: number[] = [];
    const loop = makeLoop(() => {}, (a) => alphas.push(a));
    loop.frame(0);
    loop.frame(8);
    expect(alphas[1]).toBeCloseTo(0.48, 6);
    loop.reset();
    loop.frame(5000);
    expect(alphas[2]).toBe(0);
    loop.frame(9000); // 5 steps, backlog dropped
    expect(alphas[3]).toBe(0);
  });
});
