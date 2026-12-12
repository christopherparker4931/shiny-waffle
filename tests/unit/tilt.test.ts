import { describe, expect, it } from 'vitest';
import { DEAD_ZONE, FULL_LOCK, rollToSteer, screenRoll, smoothStep } from '../../src/ui/tilt';

describe('screenRoll', () => {
  it('portrait: right edge down (gamma > 0) is a positive roll', () => {
    expect(screenRoll(0, 20, 0)).toBeCloseTo(20, 5);
    expect(screenRoll(0, -20, 0)).toBeCloseTo(-20, 5);
  });

  it('landscape 90: the top of the phone is on the left, so beta is the roll', () => {
    expect(screenRoll(15, 0, 90)).toBeCloseTo(15, 5);
    expect(screenRoll(-15, 0, 90)).toBeCloseTo(-15, 5);
  });

  it('landscape 270 and -90 are the mirror of landscape 90, so tilt is never reversed', () => {
    expect(screenRoll(15, 0, 270)).toBeCloseTo(-15, 5);
    expect(screenRoll(15, 0, -90)).toBeCloseTo(-15, 5);
  });

  it('landscape held nearly upright still reads the wheel angle', () => {
    // Phone upright in landscape 90 (gamma near -80): a wheel turn shows up in beta.
    const straight = screenRoll(0, -80, 90);
    const turned = screenRoll(10, -80, 90);
    expect(straight).toBeCloseTo(0, 5);
    expect(turned).toBeGreaterThan(5);
  });
});

describe('rollToSteer', () => {
  it('ignores tilt inside the dead zone', () => {
    expect(rollToSteer(DEAD_ZONE - 0.1, 0)).toBe(0);
    expect(rollToSteer(-(DEAD_ZONE - 0.1), 0)).toBe(0);
  });

  it('reaches full lock at FULL_LOCK and clamps beyond it', () => {
    expect(rollToSteer(FULL_LOCK, 0)).toBeCloseTo(1, 5);
    expect(rollToSteer(-60, 0)).toBe(-1);
  });

  it('is linear between the dead zone and full lock', () => {
    const mid = (DEAD_ZONE + FULL_LOCK) / 2;
    expect(rollToSteer(mid, 0)).toBeCloseTo(0.5, 5);
  });

  it('measures from the calibrated centre', () => {
    expect(rollToSteer(30, 30)).toBe(0);
    expect(rollToSteer(30 + FULL_LOCK, 30)).toBeCloseTo(1, 5);
    expect(rollToSteer(30 - FULL_LOCK, 30)).toBeCloseTo(-1, 5);
  });

  it('wraps across ±180 degrees', () => {
    expect(rollToSteer(-175, 175)).toBeGreaterThan(0);
  });
});

describe('smoothStep', () => {
  it('moves toward the target and settles within a fraction of a second', () => {
    let v = 0;
    v = smoothStep(v, 1, 1 / 60);
    expect(v).toBeGreaterThan(0);
    expect(v).toBeLessThan(1);
    for (let i = 0; i < 30; i++) v = smoothStep(v, 1, 1 / 60);
    expect(v).toBeGreaterThan(0.99);
  });
});
