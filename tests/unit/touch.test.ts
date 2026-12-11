// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { Controls, zoneAt, buttonRects, hitRects, SLOP, type ControlLayout, type Rect } from '../../src/ui/touch';

const L: ControlLayout = { width: 844, height: 390, safeLeft: 47, safeRight: 47, safeBottom: 21 };
const L2: ControlLayout = { width: 667, height: 375, safeLeft: 0, safeRight: 0, safeBottom: 0 };
const c = (r: Rect) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
const overlap = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

describe('layout', () => {
  for (const l of [L, L2]) {
    it(`sizes and placement at ${l.width}x${l.height}`, () => {
      const r = buttonRects(l);
      const names = Object.keys(r) as (keyof typeof r)[];
      for (const n of names) {
        const b = r[n];
        expect(b.w).toBeGreaterThanOrEqual(44);
        expect(b.h).toBeGreaterThanOrEqual(44);
        expect(b.y).toBeGreaterThanOrEqual(0.6 * l.height);
        expect(b.x).toBeGreaterThanOrEqual(l.safeLeft);
        expect(b.x + b.w).toBeLessThanOrEqual(l.width - l.safeRight);
        expect(b.y + b.h).toBeLessThanOrEqual(l.height - l.safeBottom);
      }
      for (const n of ['left', 'right'] as const) {
        expect(r[n].w).toBeGreaterThanOrEqual(88);
        expect(r[n].h).toBeGreaterThanOrEqual(88);
      }
      for (let i = 0; i < names.length; i++)
        for (let j = i + 1; j < names.length; j++)
          expect(overlap(r[names[i]], r[names[j]])).toBe(false);
    });
  }
  for (const l of [L, L2]) {
    it(`hit regions at ${l.width}x${l.height}: cover the buttons, no overlap, bottom 40% only`, () => {
      const v = buttonRects(l);
      const h = hitRects(l);
      const names = ['steer', 'brake', 'drift', 'special'] as const;
      const contains = (a: Rect, b: Rect) => b.x >= a.x && b.y >= a.y && b.x + b.w <= a.x + a.w && b.y + b.h <= a.y + a.h;
      expect(contains(h.steer, v.left)).toBe(true);
      expect(contains(h.steer, v.right)).toBe(true);
      for (const n of ['brake', 'drift', 'special'] as const) expect(contains(h[n], v[n])).toBe(true);
      for (const n of names) {
        expect(h[n].y).toBeGreaterThanOrEqual(0.6 * l.height);
        expect(h[n].x).toBeGreaterThanOrEqual(0);
        expect(h[n].x + h[n].w).toBeLessThanOrEqual(l.width);
        expect(h[n].y + h[n].h).toBeLessThanOrEqual(l.height);
      }
      expect(h.steer.x).toBeGreaterThanOrEqual(l.safeLeft);
      expect(h.steer.y + h.steer.h).toBeLessThanOrEqual(l.height - l.safeBottom);
      // Steering region ~1.3x the visual union (less only where clipped).
      expect(h.steer.w).toBeGreaterThan(v.right.x + v.right.w - v.left.x);
      // Split sits in the gap between ◀ and ▶.
      expect(h.steerSplit).toBeGreaterThanOrEqual(v.left.x + v.left.w);
      expect(h.steerSplit).toBeLessThanOrEqual(v.right.x);
      for (let i = 0; i < names.length; i++)
        for (let j = i + 1; j < names.length; j++) expect(overlap(h[names[i]], h[names[j]])).toBe(false);
      // Drift gets slop on its open side.
      expect(h.drift.x).toBe(v.drift.x - SLOP);
    });
  }
  it('zoneAt returns each button zone at its centre, null in the top half', () => {
    const r = buttonRects(L);
    for (const n of ['left', 'right', 'brake', 'drift', 'special'] as const) {
      const p = c(r[n]);
      expect(zoneAt(p.x, p.y, L)).toBe(n);
    }
    expect(zoneAt(400, 100, L)).toBeNull();
    expect(zoneAt(100, 10, L)).toBeNull();
  });
});

describe('Controls direct methods', () => {
  let el: HTMLElement;
  let ctl: Controls;
  let p: ReturnType<typeof buttonRects>;
  beforeEach(() => {
    el = document.createElement('div');
    document.body.appendChild(el);
    ctl = new Controls(el);
    ctl.layout(L);
    p = buttonRects(L);
  });
  afterEach(() => ctl.dispose());
  const at = (n: keyof ReturnType<typeof buttonRects>) => c(p[n]);

  it('sets touch-action none', () => expect(el.style.touchAction).toBe('none'));

  it('left/right/both steer', () => {
    ctl.pointerDown(1, at('left').x, at('left').y);
    expect(ctl.state.steer).toBe(-1);
    ctl.pointerDown(2, at('right').x, at('right').y);
    expect(ctl.state.steer).toBe(0);
    ctl.pointerUp(1);
    expect(ctl.state.steer).toBe(1);
  });

  it('lifting steering pointer keeps drift held by another pointer', () => {
    ctl.pointerDown(1, at('left').x, at('left').y);
    ctl.pointerDown(2, at('drift').x, at('drift').y);
    ctl.pointerUp(1);
    expect(ctl.state.steer).toBe(0);
    expect(ctl.state.drift).toBe(true);
    ctl.pointerUp(2);
    expect(ctl.state.drift).toBe(false);
  });

  it('brake and special are held booleans', () => {
    ctl.pointerDown(1, at('brake').x, at('brake').y);
    ctl.pointerDown(2, at('special').x, at('special').y);
    expect(ctl.state.brake).toBe(true);
    expect(ctl.state.special).toBe(true);
    ctl.pointerUp(1);
    ctl.pointerUp(2);
    expect(ctl.state.brake).toBe(false);
    expect(ctl.state.special).toBe(false);
  });

  it('left slides to right, to null releases, and back re-engages', () => {
    ctl.pointerDown(1, at('left').x, at('left').y);
    ctl.pointerMove(1, at('right').x, at('right').y);
    expect(ctl.state.steer).toBe(1);
    ctl.pointerMove(1, at('left').x, at('left').y);
    expect(ctl.state.steer).toBe(-1);
    ctl.pointerMove(1, 400, 50);
    expect(ctl.state.steer).toBe(0);
    ctl.pointerMove(1, at('left').x, at('left').y); // re-engages
    expect(ctl.state.steer).toBe(-1);
  });

  it('stepped slide from ◀ to ▶ in 4 px steps reaches +1 with no step at 0', () => {
    const y = at('left').y;
    const x0 = at('left').x, x1 = at('right').x;
    ctl.pointerDown(1, x0, y);
    const seen: number[] = [ctl.state.steer];
    for (let x = x0 + 4; x <= x1; x += 4) {
      ctl.pointerMove(1, x, y);
      seen.push(ctl.state.steer);
    }
    expect(seen[0]).toBe(-1);
    expect(seen[seen.length - 1]).toBe(1);
    expect(seen.every((v) => v !== 0)).toBe(true);
    // Exactly one switch, from -1 to +1.
    expect(seen.filter((v, i) => i > 0 && v !== seen[i - 1]).length).toBe(1);
    // Also across the whole steering region, at the top and bottom of the visual buttons.
    for (const yy of [p.left.y + 1, p.left.y + p.left.h - 1]) {
      ctl.pointerMove(1, p.left.x, yy);
      expect(ctl.state.steer).toBe(-1);
      for (let x = p.left.x; x < p.right.x + p.right.w; x += 4) {
        ctl.pointerMove(1, x, yy);
        expect(ctl.state.steer).not.toBe(0);
      }
      expect(ctl.state.steer).toBe(1);
    }
  });

  it('a touch landing 5 px outside ◀ (left of it, or below it) engages left', () => {
    ctl.pointerDown(1, p.left.x - 5, at('left').y);
    expect(ctl.state.steer).toBe(-1);
    ctl.pointerUp(1);
    ctl.pointerDown(2, at('left').x, p.left.y + p.left.h + 5);
    expect(ctl.state.steer).toBe(-1);
  });

  it('drift: sliding off releases, sliding back re-engages', () => {
    ctl.pointerDown(1, at('drift').x, at('drift').y);
    expect(ctl.state.drift).toBe(true);
    ctl.pointerMove(1, at('drift').x, p.drift.y - SLOP - 10); // well above the slop
    expect(ctl.state.drift).toBe(false);
    ctl.pointerMove(1, at('drift').x, p.drift.y - SLOP / 2); // inside the slop again
    expect(ctl.state.drift).toBe(true);
    ctl.pointerMove(1, at('drift').x, at('drift').y);
    expect(ctl.state.drift).toBe(true);
  });

  it('a touch landing just outside drift engages it (slop)', () => {
    ctl.pointerDown(1, p.drift.x - 10, at('drift').y);
    expect(ctl.state.drift).toBe(true);
  });

  it('a pointer that went down on nothing takes the first control it moves into', () => {
    ctl.pointerDown(1, 400, 50);
    expect(ctl.state.steer).toBe(0);
    ctl.pointerMove(1, at('right').x, at('right').y);
    expect(ctl.state.steer).toBe(1);
    ctl.pointerMove(1, at('drift').x, at('drift').y); // now bound to steering: drift not taken
    expect(ctl.state.steer).toBe(0);
    expect(ctl.state.drift).toBe(false);
  });

  it('two pointers stay independent while sliding', () => {
    ctl.pointerDown(1, at('left').x, at('left').y);
    ctl.pointerDown(2, at('drift').x, at('drift').y);
    ctl.pointerMove(1, at('right').x, at('right').y);
    expect(ctl.state.steer).toBe(1);
    expect(ctl.state.drift).toBe(true);
    ctl.pointerMove(2, 400, 50);
    expect(ctl.state.drift).toBe(false);
    expect(ctl.state.steer).toBe(1);
    ctl.pointerUp(1);
    expect(ctl.state.steer).toBe(0);
    ctl.pointerMove(2, at('drift').x, at('drift').y);
    expect(ctl.state.drift).toBe(true);
  });

  it('steering pointer sliding onto another button releases', () => {
    ctl.pointerDown(1, at('right').x, at('right').y);
    ctl.pointerMove(1, at('drift').x, at('drift').y);
    expect(ctl.state.steer).toBe(0);
    expect(ctl.state.drift).toBe(false);
  });

  it('drift pointer leaving the button releases', () => {
    ctl.pointerDown(1, at('drift').x, at('drift').y);
    ctl.pointerMove(1, at('brake').x, at('brake').y);
    expect(ctl.state.drift).toBe(false);
    expect(ctl.state.brake).toBe(false);
  });

  it('unknown ids are ignored', () => {
    ctl.pointerDown(1, at('left').x, at('left').y);
    ctl.pointerUp(99);
    ctl.pointerMove(99, 0, 0);
    expect(ctl.state.steer).toBe(-1);
  });

  it('two pointers on the same steering zone need both lifted', () => {
    ctl.pointerDown(1, at('left').x, at('left').y);
    ctl.pointerDown(2, at('left').x, at('left').y);
    ctl.pointerUp(1);
    expect(ctl.state.steer).toBe(-1);
    ctl.pointerUp(2);
    expect(ctl.state.steer).toBe(0);
  });
});

describe('Controls DOM events', () => {
  it('handles real pointer events, keyboard, and dispose', () => {
    const el = document.createElement('div');
    document.body.appendChild(el);
    const ctl = new Controls(el);
    ctl.layout(L);
    const p = c(buttonRects(L).drift);
    const down = new Event('pointerdown', { cancelable: true, bubbles: true }) as any;
    Object.assign(down, { pointerId: 7, clientX: p.x, clientY: p.y });
    el.dispatchEvent(down);
    expect(down.defaultPrevented).toBe(true);
    expect(ctl.state.drift).toBe(true);
    const up = new Event('pointercancel', { cancelable: true, bubbles: true }) as any;
    Object.assign(up, { pointerId: 7, clientX: p.x, clientY: p.y });
    el.dispatchEvent(up);
    expect(ctl.state.drift).toBe(false);

    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowLeft' }));
    expect(ctl.state.steer).toBe(-1);
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyD' }));
    expect(ctl.state.steer).toBe(0);
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'ArrowLeft' }));
    expect(ctl.state.steer).toBe(1);
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' }));
    expect(ctl.state.drift).toBe(true);

    ctl.dispose();
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'ShiftLeft' }));
    expect(ctl.state.special).toBe(false);
    const d2 = new Event('pointerdown', { cancelable: true, bubbles: true }) as any;
    Object.assign(d2, { pointerId: 8, clientX: p.x, clientY: p.y });
    el.dispatchEvent(d2);
    expect(d2.defaultPrevented).toBe(false);
  });
});

describe('Controls focus and capture loss', () => {
  const mk = () => {
    const el = document.createElement('div');
    document.body.appendChild(el);
    const ctl = new Controls(el);
    ctl.layout(L);
    return { el, ctl, r: buttonRects(L) };
  };
  const ev = (type: string, id: number) => {
    const e = new Event(type, { cancelable: true, bubbles: true }) as any;
    e.pointerId = id;
    return e;
  };

  it('window blur clears held keys and held pointer zones', () => {
    const { ctl, r } = mk();
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowLeft' }));
    ctl.pointerDown(1, c(r.drift).x, c(r.drift).y);
    expect(ctl.state.steer).toBe(-1);
    expect(ctl.state.drift).toBe(true);
    window.dispatchEvent(new Event('blur'));
    expect(ctl.state.steer).toBe(0);
    expect(ctl.state.drift).toBe(false);
    ctl.dispose();
  });

  it('lostpointercapture releases only that pointer', () => {
    const { el, ctl, r } = mk();
    ctl.pointerDown(1, c(r.left).x, c(r.left).y);
    ctl.pointerDown(2, c(r.drift).x, c(r.drift).y);
    el.dispatchEvent(ev('lostpointercapture', 1));
    expect(ctl.state.steer).toBe(0);
    expect(ctl.state.drift).toBe(true);
    ctl.dispose();
  });

  it('dispose removes blur and lostpointercapture listeners', () => {
    const { el, ctl, r } = mk();
    ctl.dispose();
    ctl.pointerDown(1, c(r.drift).x, c(r.drift).y);
    window.dispatchEvent(new Event('blur'));
    expect(ctl.state.drift).toBe(true);
    el.dispatchEvent(ev('lostpointercapture', 1));
    expect(ctl.state.drift).toBe(true);
  });
});
