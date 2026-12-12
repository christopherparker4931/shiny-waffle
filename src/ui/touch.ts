import type { InputState } from '../game/types';

export interface ControlLayout { width: number; height: number; safeLeft: number; safeRight: number; safeBottom: number }
export type Zone = 'left' | 'right' | 'brake' | 'drift' | 'special' | null;
export interface Rect { x: number; y: number; w: number; h: number }

const MARGIN = 12;
const GAP = 12;
const STEER = 100;
const DRIFT = 100;
const SMALL = 52;

/** Button rectangles in CSS px (origin top-left). Everything sits in the bottom 40%. */
export function buttonRects(l: ControlLayout): Record<'left' | 'right' | 'brake' | 'drift' | 'special', Rect> {
  const bottom = l.height - l.safeBottom - MARGIN;
  const leftEdge = l.safeLeft + MARGIN;
  const rightEdge = l.width - l.safeRight - MARGIN;
  const brake: Rect = { x: rightEdge - SMALL, y: bottom - SMALL, w: SMALL, h: SMALL };
  return {
    left: { x: leftEdge, y: bottom - STEER, w: STEER, h: STEER },
    right: { x: leftEdge + STEER + GAP, y: bottom - STEER, w: STEER, h: STEER },
    brake,
    drift: { x: brake.x - GAP - DRIFT, y: bottom - DRIFT, w: DRIFT, h: DRIFT },
    special: { x: brake.x, y: brake.y - GAP - SMALL, w: SMALL, h: SMALL },
  };
}

/** Steering hit region: the union of ◀ ▶ scaled by this factor about its centre (then clipped). */
const STEER_HIT_SCALE = 1.3;
/** Extra hit area around the drift, brake and special buttons (trimmed so neighbours never overlap). */
export const SLOP = 24;
const TOP_LIMIT = 0.6; // nothing may be hit in the top 60% of the screen

export type HitName = 'steer' | 'brake' | 'drift' | 'special';
export interface HitRegions extends Record<HitName, Rect> {
  /** x where steering switches from left (-1) to right (+1): the centre of the gap between ◀ and ▶. */
  steerSplit: number;
}

const inside = (x: number, y: number, b: Rect) => x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h;

function clip(r: Rect, x0: number, y0: number, x1: number, y1: number): Rect {
  const x = Math.max(r.x, x0), y = Math.max(r.y, y0);
  return { x, y, w: Math.max(0, Math.min(r.x + r.w, x1) - x), h: Math.max(0, Math.min(r.y + r.h, y1) - y) };
}

/**
 * Touch hit regions (larger than the visual buttons, which `buttonRects` gives for drawing).
 * Steering is one region over the bottom-left block, split at `steerSplit` with no dead gap;
 * drift/brake/special get `SLOP` px of extra area, trimmed at the middle of the gap between
 * neighbours so no two regions overlap. Nothing reaches into the top 60% of the screen.
 */
export function hitRects(l: ControlLayout): HitRegions {
  const r = buttonRects(l);
  const top = TOP_LIMIT * l.height;
  // Steering: 1.3x the union of ◀ ▶ about its centre, clipped to the screen and the safe insets.
  const ux0 = r.left.x, ux1 = r.right.x + r.right.w;
  const uy0 = Math.min(r.left.y, r.right.y), uy1 = Math.max(r.left.y + r.left.h, r.right.y + r.right.h);
  const cx = (ux0 + ux1) / 2, cy = (uy0 + uy1) / 2;
  const hw = ((ux1 - ux0) * STEER_HIT_SCALE) / 2, hh = ((uy1 - uy0) * STEER_HIT_SCALE) / 2;
  const regions: Record<HitName, Rect> = {
    steer: clip({ x: cx - hw, y: cy - hh, w: 2 * hw, h: 2 * hh }, l.safeLeft, top, l.width - l.safeRight, l.height - l.safeBottom),
    brake: grow(r.brake),
    drift: grow(r.drift),
    special: grow(r.special),
  };
  // Trim overlapping neighbours at the middle of the gap between their visual buttons.
  const vis: Record<HitName, Rect> = { steer: { x: ux0, y: uy0, w: ux1 - ux0, h: uy1 - uy0 }, brake: r.brake, drift: r.drift, special: r.special };
  const names: HitName[] = ['steer', 'drift', 'special', 'brake'];
  for (let i = 0; i < names.length; i++) {
    for (let j = i + 1; j < names.length; j++) {
      const A = regions[names[i]], B = regions[names[j]];
      if (!(A.x < B.x + B.w && B.x < A.x + A.w && A.y < B.y + B.h && B.y < A.y + A.h)) continue;
      const a = vis[names[i]], b = vis[names[j]];
      if (a.x + a.w <= b.x || b.x + b.w <= a.x) {
        const [P, Q, p, q] = a.x < b.x ? [A, B, a, b] : [B, A, b, a];
        const mid = (p.x + p.w + q.x) / 2;
        trimRight(P, mid);
        trimLeft(Q, mid);
      } else {
        const [P, Q, p, q] = a.y < b.y ? [A, B, a, b] : [B, A, b, a];
        const mid = (p.y + p.h + q.y) / 2;
        trimBottom(P, mid);
        trimTop(Q, mid);
      }
    }
  }
  return { ...regions, steerSplit: cx };

  function grow(b: Rect): Rect {
    return clip({ x: b.x - SLOP, y: b.y - SLOP, w: b.w + 2 * SLOP, h: b.h + 2 * SLOP }, 0, top, l.width, l.height);
  }
}
function trimRight(r: Rect, x: number): void { r.w = Math.max(0, Math.min(r.x + r.w, x) - r.x); }
function trimLeft(r: Rect, x: number): void { const e = r.x + r.w; r.x = Math.max(r.x, x); r.w = Math.max(0, e - r.x); }
function trimBottom(r: Rect, y: number): void { r.h = Math.max(0, Math.min(r.y + r.h, y) - r.y); }
function trimTop(r: Rect, y: number): void { const e = r.y + r.h; r.y = Math.max(r.y, y); r.h = Math.max(0, e - r.y); }

/** Which control a touch at (x, y) hits, using the hit regions (not the visual buttons). */
export function zoneAt(x: number, y: number, l: ControlLayout): Zone {
  const h = hitRects(l);
  if (inside(x, y, h.steer)) return x < h.steerSplit ? 'left' : 'right';
  for (const z of ['drift', 'brake', 'special'] as const) if (inside(x, y, h[z])) return z;
  return null;
}

const groupOf = (z: Zone): 'steer' | 'brake' | 'drift' | 'special' | null => (z === 'left' || z === 'right' ? 'steer' : z);

export class Controls {
  readonly state: InputState = { steer: 0, brake: false, drift: false, special: false };
  private lay: ControlLayout;
  /** Control group each pointer is bound to: 'steer', a button, or null (went down on nothing yet). */
  private bound = new Map<number, 'steer' | 'brake' | 'drift' | 'special' | null>();
  private current = new Map<number, Zone>(); // zone each pointer currently holds
  private keys = new Set<string>();
  /** True while a finger or key holds ◀ or ▶ (it then wins over tilt steering). */
  steerHeld = false;

  constructor(private el: HTMLElement) {
    el.style.touchAction = 'none';
    this.lay = { width: el.clientWidth, height: el.clientHeight, safeLeft: 0, safeRight: 0, safeBottom: 0 };
    el.addEventListener('pointerdown', this.onDown);
    el.addEventListener('pointermove', this.onMove);
    el.addEventListener('pointerup', this.onUp);
    el.addEventListener('pointercancel', this.onUp);
    el.addEventListener('lostpointercapture', this.onUp);
    window.addEventListener('blur', this.releaseAll);
    document.addEventListener('visibilitychange', this.onVisibility);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    this.layout(this.lay);
  }

  layout(l: ControlLayout): void { this.lay = l; }

  /**
   * A pointer binds to the first control it touches (on down, or when a pointer that went down on
   * nothing moves into one). Steering pointers follow the finger across the whole steering region
   * (left/right recomputed on every move). Button pointers hold their button while inside its hit
   * region, release when they leave it, and re-engage if they come back. A pointer never takes a
   * control other than the one it is bound to.
   */
  pointerDown(id: number, x: number, y: number): void {
    const z = zoneAt(x, y, this.lay);
    this.bound.set(id, groupOf(z));
    this.current.set(id, z);
    this.recompute();
  }

  pointerMove(id: number, x: number, y: number): void {
    if (!this.bound.has(id)) return;
    let g = this.bound.get(id) ?? null;
    const z = zoneAt(x, y, this.lay);
    if (g === null) {
      g = groupOf(z);
      this.bound.set(id, g);
    }
    const held: Zone = g === null || groupOf(z) !== g ? null : z;
    if (this.current.get(id) === held) return;
    this.current.set(id, held);
    this.recompute();
  }

  pointerUp(id: number): void {
    if (!this.bound.has(id)) return;
    this.bound.delete(id);
    this.current.delete(id);
    this.recompute();
  }

  dispose(): void {
    const el = this.el;
    el.removeEventListener('pointerdown', this.onDown);
    el.removeEventListener('pointermove', this.onMove);
    el.removeEventListener('pointerup', this.onUp);
    el.removeEventListener('pointercancel', this.onUp);
    el.removeEventListener('lostpointercapture', this.onUp);
    window.removeEventListener('blur', this.releaseAll);
    document.removeEventListener('visibilitychange', this.onVisibility);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    this.bound.clear();
    this.current.clear();
    this.keys.clear();
    this.recompute();
  }

  private recompute(): void {
    const held = new Set<Zone>(this.current.values());
    const k = this.keys;
    const left = held.has('left') || k.has('ArrowLeft') || k.has('KeyA');
    const right = held.has('right') || k.has('ArrowRight') || k.has('KeyD');
    this.state.steer = (right ? 1 : 0) - (left ? 1 : 0);
    this.steerHeld = left || right;
    this.state.brake = held.has('brake') || k.has('ArrowDown') || k.has('KeyS');
    this.state.drift = held.has('drift') || k.has('Space');
    this.state.special = held.has('special') || k.has('ShiftLeft') || k.has('ShiftRight');
  }

  /** Release every held pointer and key (pause, blur, hidden tab). */
  releaseAll = (): void => {
    this.bound.clear();
    this.current.clear();
    this.keys.clear();
    this.recompute();
  };
  private onVisibility = (): void => {
    if (document.visibilityState === 'hidden') this.releaseAll();
  };

  private onDown = (e: PointerEvent): void => {
    e.preventDefault();
    try { this.el.setPointerCapture?.(e.pointerId); } catch { /* not capturable */ }
    this.pointerDown(e.pointerId, e.clientX, e.clientY);
  };
  private onMove = (e: PointerEvent): void => {
    e.preventDefault();
    this.pointerMove(e.pointerId, e.clientX, e.clientY);
  };
  private onUp = (e: PointerEvent): void => {
    e.preventDefault();
    this.pointerUp(e.pointerId);
  };
  private onKeyDown = (e: KeyboardEvent): void => {
    if (!KEYS.has(e.code)) return;
    e.preventDefault();
    this.keys.add(e.code);
    this.recompute();
  };
  private onKeyUp = (e: KeyboardEvent): void => {
    if (!KEYS.has(e.code)) return;
    this.keys.delete(e.code);
    this.recompute();
  };
}

const KEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowDown', 'KeyA', 'KeyD', 'KeyS', 'Space', 'ShiftLeft', 'ShiftRight']);
