import type { Character } from './characters';
import type { Vec2 } from './types';

export interface SpecialState {
  meter: number; // 0..1
  active: number; // seconds left
  trail: { pos: Vec2; age: number }[];
  /** Ids already hit by the current ram activation. */
  hit?: string[];
}

export const SPECIALS = {
  meterPerDriftSecond: 0.25,
  sparkTrail: { duration: 3, slow: 0.7, radius: 2 },
  waveSurge: { duration: 1.2, push: 6, radius: 5 },
  ram: { duration: 1.0, bump: 10 },
};

export const TRAIL_INTERVAL = 0.1;

export function newSpecialState(): SpecialState {
  return { meter: 0, active: 0, trail: [] };
}

export function tryActivate(s: SpecialState, kind: Character['special']): SpecialState {
  if (s.meter !== 1) return s;
  return { ...s, meter: 0, active: SPECIALS[kind].duration, hit: [] };
}

export function chargeMeter(s: SpecialState, drifting: boolean, dt: number): SpecialState {
  if (!drifting || s.meter >= 1) return s;
  return { ...s, meter: Math.min(1, s.meter + SPECIALS.meterPerDriftSecond * dt) };
}
