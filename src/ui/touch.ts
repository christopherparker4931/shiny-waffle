import type { InputState } from '../game/types';

export interface ControlLayout { width: number; height: number; safeLeft: number; safeRight: number; safeBottom: number }
export type Zone = 'left' | 'right' | 'brake' | 'drift' | 'special' | null;
export interface Rect { x: number; y: number; w: number; h: number }

const MARGIN = 12;
const GAP = 12;
const STEER = 100;
const DRIFT = 100;
const SMALL = 52;
const ORDER = ['left', 'right', 'brake', 'drift', 'special'] as const;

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

export function zoneAt(x: number, y: number, l: ControlLayout): Zone {
  const r = buttonRects(l);
  for (const z of ORDER) {
    const b = r[z];
    if (x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h) return z;
  }
  return null;
}

const isSteer = (z: Zone) => z === 'left' || z === 'right';

export class Controls {
  readonly state: InputState = { steer: 0, brake: false, drift: false, special: false };
  private lay: ControlLayout;
  private origin = new Map<number, Zone>(); // zone each pointer started in
  private current = new Map<number, Zone>(); // zone each pointer currently holds
  private keys = new Set<string>();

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

  pointerDown(id: number, x: number, y: number): void {
    const z = zoneAt(x, y, this.lay);
    this.origin.set(id, z);
    this.current.set(id, z);
    this.recompute();
  }

  pointerMove(id: number, x: number, y: number): void {
    if (!this.origin.has(id)) return;
    const start = this.origin.get(id)!;
    const cur = this.current.get(id)!;
    if (cur === null) return; // already released
    const z = zoneAt(x, y, this.lay);
    if (isSteer(start)) this.current.set(id, isSteer(z) ? z : null);
    else this.current.set(id, z === start ? z : null);
    this.recompute();
  }

  pointerUp(id: number): void {
    if (!this.origin.has(id)) return;
    this.origin.delete(id);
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
    this.origin.clear();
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
    this.state.brake = held.has('brake') || k.has('ArrowDown') || k.has('KeyS');
    this.state.drift = held.has('drift') || k.has('Space');
    this.state.special = held.has('special') || k.has('ShiftLeft') || k.has('ShiftRight');
  }

  private releaseAll = (): void => {
    this.origin.clear();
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
