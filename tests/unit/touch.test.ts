// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { Controls, zoneAt, buttonRects, type ControlLayout, type Rect } from '../../src/ui/touch';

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

  it('left slides to right, and to null releases', () => {
    ctl.pointerDown(1, at('left').x, at('left').y);
    ctl.pointerMove(1, at('right').x, at('right').y);
    expect(ctl.state.steer).toBe(1);
    ctl.pointerMove(1, at('left').x, at('left').y);
    expect(ctl.state.steer).toBe(-1);
    ctl.pointerMove(1, 400, 50);
    expect(ctl.state.steer).toBe(0);
    ctl.pointerMove(1, at('left').x, at('left').y); // does not re-engage
    expect(ctl.state.steer).toBe(0);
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
