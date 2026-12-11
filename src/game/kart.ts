import type { InputState, Stats, Vec2 } from './types';
import type { Track } from './track';

export interface KartState {
  pos: Vec2;
  heading: number;
  speed: number;
  drifting: boolean;
  driftDir: -1 | 0 | 1;
  /** Seconds of accumulated drift charge. */
  driftCharge: number;
  boostTime: number;
  immuneTime: number;
  /** Seconds before another wall hit may cost speed (0 = ready). */
  wallCooldown: number;
}

export const KART = {
  baseMaxSpeed: 28,
  boostMultiplier: 1.35,
  offroadMultiplier: 0.5,
  driftLevels: [0.6, 1.2, 2.0],
  boostTimes: [0.5, 0.9, 1.4],
};

const BASE_ACCEL = 10; // m/s^2 at stat factor 1
const DRAG = 8; // m/s^2 when above the speed cap
const BRAKE = 30; // m/s^2
const REVERSE_FRACTION = 0.25;
const BASE_TURN = 1.9; // rad/s at full steer
const DRIFT_MIN_STEER = 0.3;
const DRIFT_MIN_SPEED = 0.4; // fraction of max
const WALL_MARGIN = 0.5;
/** Speed kept on a wall hit, and the time before another hit may cost speed again. */
export const WALL = { keep: 0.75, cooldown: 0.3 };

const f = (stat: number): number => 0.85 + 0.06 * stat;

export function newKart(pos: Vec2, heading: number): KartState {
  return { pos: { ...pos }, heading, speed: 0, drifting: false, driftDir: 0, driftCharge: 0, boostTime: 0, immuneTime: 0, wallCooldown: 0 };
}

/**
 * Soft wall contact: if `pos` is in the wall, put it back just inside the offroad edge and turn
 * `heading` onto the track tangent nearest to it (keeping the direction of travel), so the kart
 * slides along the wall instead of re-hitting it. Returns null when there is no contact.
 */
export function wallContact(pos: Vec2, heading: number, track: Track): { pos: Vec2; heading: number } | null {
  if (track.surfaceAt(pos) !== 'wall') return null;
  const p = track.project(pos);
  const c = track.sample(p.s);
  const edge = track.def.width / 2 + track.def.offroadWidth - WALL_MARGIN;
  const lat = Math.sign(p.lateral || 1) * edge;
  let along = Math.atan2(c.tangent.x, c.tangent.z);
  if (Math.cos(along - heading) < 0) along += Math.PI;
  const turn = Math.atan2(Math.sin(along - heading), Math.cos(along - heading));
  return { pos: { x: c.pos.x + -c.tangent.z * lat, z: c.pos.z + c.tangent.x * lat }, heading: heading + turn };
}

function approach(v: number, target: number, step: number): number {
  return v < target ? Math.min(target, v + step) : Math.max(target, v - step);
}

export function stepKart(k: KartState, input: InputState, stats: Stats, track: Track, dt: number): KartState {
  const maxSpeed = KART.baseMaxSpeed * f(stats.speed);
  let { heading, speed, drifting, driftDir, driftCharge, boostTime } = k;
  const immuneTime = Math.max(0, k.immuneTime - dt);
  let wallCooldown = Math.max(0, (k.wallCooldown ?? 0) - dt);
  boostTime = Math.max(0, boostTime - dt);

  // Drift start / end.
  if (drifting && (!input.drift || speed < DRIFT_MIN_SPEED * maxSpeed)) {
    if (input.drift === false) {
      let level = -1;
      for (let i = 0; i < KART.driftLevels.length; i++) if (driftCharge >= KART.driftLevels[i]) level = i;
      if (level >= 0) boostTime = KART.boostTimes[level];
    }
    drifting = false;
    driftDir = 0;
    driftCharge = 0;
  } else if (!drifting && input.drift && Math.abs(input.steer) >= DRIFT_MIN_STEER && speed >= DRIFT_MIN_SPEED * maxSpeed) {
    drifting = true;
    driftDir = input.steer > 0 ? 1 : -1;
    driftCharge = 0;
  }
  if (drifting) driftCharge += dt;

  // Speed.
  let cap = maxSpeed * (boostTime > 0 ? KART.boostMultiplier : 1);
  if (track.surfaceAt(k.pos) === 'offroad') cap = maxSpeed * KART.offroadMultiplier;
  if (input.brake) {
    if (speed > 0) speed = Math.max(0, speed - BRAKE * dt);
    else speed = Math.max(-REVERSE_FRACTION * maxSpeed, speed - BASE_ACCEL * f(stats.accel) * dt);
  } else if (speed > cap) {
    speed = Math.max(cap, speed - DRAG * dt);
  } else {
    speed = approach(speed, cap, BASE_ACCEL * f(stats.accel) * dt);
  }

  // Steering.
  let steer = Math.max(-1, Math.min(1, input.steer));
  if (drifting) steer = driftDir * (0.6 + 0.4 * Math.max(-1, Math.min(1, steer * driftDir)));
  const speedFactor = Math.min(1, Math.abs(speed) / 8);
  heading += steer * BASE_TURN * f(stats.grip) * speedFactor * Math.sign(speed || 1) * dt;

  // Move.
  let pos: Vec2 = {
    x: k.pos.x + Math.sin(heading) * speed * dt,
    z: k.pos.z + Math.cos(heading) * speed * dt,
  };

  // Walls bounce softly: slide along the wall, lose a quarter of the speed at most once per cooldown.
  const hit = wallContact(pos, heading, track);
  if (hit) {
    pos = hit.pos;
    heading = hit.heading;
    if (wallCooldown <= 0) {
      speed *= WALL.keep;
      wallCooldown = WALL.cooldown;
    }
  }

  return { pos, heading, speed, drifting, driftDir, driftCharge, boostTime, immuneTime, wallCooldown };
}
