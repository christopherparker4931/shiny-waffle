const MAX_FRAME = 0.1; // s: longer frames (hidden tab, lock screen) are clamped
const MAX_STEPS = 5;

/**
 * Fixed-step accumulator. `frame(nowMs)` runs whole `step(fixedDt)` calls for the time since the
 * previous frame (clamped to 0.1 s, at most 5 steps; any excess is dropped, never caught up), then
 * calls `render(alpha)` once. `alpha = acc / fixedDt` in [0, 1] is how far the leftover time
 * reaches into the next step, so the renderer can interpolate between the previous and current
 * simulation states (no 1,1,0 step judder on 90/120 Hz screens). The first frame after creation or
 * `reset()` only sets the baseline (alpha 0).
 */
export function makeLoop(
  step: (dt: number) => void,
  render: (alpha: number) => void,
  fixedDt = 1 / 60,
): { frame(nowMs: number): void; reset(): void } {
  let last: number | null = null;
  let acc = 0;
  return {
    frame(nowMs: number): void {
      if (last !== null) {
        const dt = Math.min(MAX_FRAME, Math.max(0, (nowMs - last) / 1000));
        acc += dt;
        let n = 0;
        // Small epsilon so 16.7 ms frames at 60 Hz don't drift into skipped steps.
        while (acc >= fixedDt - 1e-9 && n < MAX_STEPS) {
          step(fixedDt);
          acc -= fixedDt;
          n++;
        }
        if (n === MAX_STEPS || acc < 0) acc = 0; // drop any backlog: no catch-up burst
      }
      last = nowMs;
      render(Math.min(1, Math.max(0, acc / fixedDt)));
    },
    reset(): void {
      last = null;
      acc = 0;
    },
  };
}
