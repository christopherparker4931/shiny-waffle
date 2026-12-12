/**
 * Phone tilt steering. Hold the phone sideways like a steering wheel: tip the right edge down to
 * steer right. The angle you hold the phone at "GO!" is straight ahead.
 */

const DEG = Math.PI / 180;
/** Tilt (degrees) that is ignored, so small hand shakes do not steer. */
export const DEAD_ZONE = 3;
/** Tilt (degrees) that gives full steering lock. */
export const FULL_LOCK = 25;
/** Smoothing time constant (s): high enough to hide sensor jitter, low enough to feel direct. */
export const SMOOTH_TAU = 0.06;
/** If no sensor data arrives this long after tilt is switched on, the phone has no tilt sensor. */
export const NO_DATA_MS = 1500;

/**
 * How far the screen's right edge points down, in degrees (positive = right edge down), from
 * deviceorientation beta/gamma (degrees) and the screen rotation angle (degrees: 0, 90, 180, 270
 * or -90). It is the angle between the screen's horizontal axis and the ground, so it works
 * whether the phone is held upright or nearly flat, and is never reversed by screen rotation.
 */
export function screenRoll(beta: number, gamma: number, screenAngle: number): number {
  const b = beta * DEG, g = gamma * DEG, t = screenAngle * DEG;
  // "Down" in device axes is (cos b sin g, -sin b, -cos b cos g); the screen's right axis in device
  // axes is (cos t, -sin t, 0). Their dot product is the sine of the roll.
  const s = Math.cos(t) * Math.cos(b) * Math.sin(g) + Math.sin(t) * Math.sin(b);
  return Math.asin(Math.max(-1, Math.min(1, s))) / DEG;
}

/** Steering in [-1, 1] from a roll and the calibrated centre roll (both degrees). */
export function rollToSteer(roll: number, center: number, dead = DEAD_ZONE, full = FULL_LOCK): number {
  let d = roll - center;
  if (d > 180) d -= 360;
  if (d < -180) d += 360;
  const mag = Math.abs(d);
  if (mag <= dead) return 0;
  return Math.sign(d) * Math.min(1, (mag - dead) / (full - dead));
}

/** One step of exponential smoothing from `prev` toward `target`. */
export function smoothStep(prev: number, target: number, dt: number, tau = SMOOTH_TAU): number {
  return prev + (target - prev) * (1 - Math.exp(-dt / Math.max(1e-6, tau)));
}

/** The screen rotation angle in degrees, using the old iOS API when the new one is missing. */
export function currentScreenAngle(): number {
  const a = screen.orientation?.angle;
  if (typeof a === 'number') return a;
  const w = (window as unknown as { orientation?: number }).orientation;
  return typeof w === 'number' ? w : 0;
}

/** True on touch devices that have the tilt event (desktops never show the switch). */
export function tiltSupported(): boolean {
  return typeof DeviceOrientationEvent !== 'undefined' && (navigator.maxTouchPoints ?? 0) > 0;
}

type PermissionFn = () => Promise<'granted' | 'denied' | 'default' | 'prompt'>;

/**
 * Ask for tilt permission. Must be called from inside a tap handler (iOS rule). Browsers without
 * the permission step are always allowed. Only a clear "denied" blocks: an undecided answer
 * ("prompt", "default") is tried, and the no-sensor-data check catches a sensor that stays silent.
 */
export function requestTiltPermission(): Promise<boolean> {
  const fn = (DeviceOrientationEvent as unknown as { requestPermission?: PermissionFn }).requestPermission;
  if (typeof fn !== 'function') return Promise.resolve(true);
  try {
    return fn.call(DeviceOrientationEvent).then((r) => r !== 'denied', () => false);
  } catch {
    return Promise.resolve(false);
  }
}

/** Live tilt input: listens to the sensor and gives a smoothed steering value. */
export class TiltInput {
  /** Latest roll in degrees, or null before the first sensor event. */
  roll: number | null = null;
  center = 0;
  steer = 0;

  start(): void {
    window.addEventListener('deviceorientation', this.onOrientation);
  }

  stop(): void {
    window.removeEventListener('deviceorientation', this.onOrientation);
    this.steer = 0;
  }

  /** The way the phone is held now becomes straight ahead. */
  calibrate(): void {
    if (this.roll !== null) this.center = this.roll;
    this.steer = 0;
  }

  /** Advance the smoothing by dt seconds and return the steering value in [-1, 1]. */
  update(dt: number): number {
    const target = this.roll === null ? 0 : rollToSteer(this.roll, this.center);
    this.steer = smoothStep(this.steer, target, dt);
    if (Math.abs(this.steer) < 1e-3 && target === 0) this.steer = 0;
    return this.steer;
  }

  private onOrientation = (e: DeviceOrientationEvent): void => {
    if (e.beta === null || e.gamma === null) return;
    this.roll = screenRoll(e.beta, e.gamma, currentScreenAngle());
  };
}
