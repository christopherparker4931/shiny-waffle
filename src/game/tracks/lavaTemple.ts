import type { TrackDef } from '../track';

/**
 * Lava Temple: original layout. Start/finish on a long straight (with the jump marker
 * around the middle of it), a wide sweeping right-hander, a back stretch, one hairpin,
 * then a wide sweeping return. Travels counter-clockwise seen from +y (x right, z up).
 */
export const lavaTemple: TrackDef = {
  name: 'Lava Temple',
  width: 14,
  offroadWidth: 6,
  checkpoints: 12,
  startIndex: 0,
  points: [
    { x: -110, z: 0 }, // 0 start/finish
    { x: -20, z: 0 }, // 1 jump marker on the long straight
    { x: 80, z: 0 },
    { x: 150, z: 4 }, // hairpin
    { x: 185, z: 32 },
    { x: 150, z: 62 },
    { x: 80, z: 68 },
    { x: 10, z: 85 },
    { x: -60, z: 120 }, // sweeping turn
    { x: -130, z: 145 },
    { x: -195, z: 115 },
    { x: -210, z: 55 },
    { x: -180, z: 10 },
  ],
};
