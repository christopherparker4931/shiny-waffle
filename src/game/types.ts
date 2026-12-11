export interface Vec2 { x: number; z: number }
export interface InputState { steer: number /* -1..1 */; brake: boolean; drift: boolean; special: boolean }
export interface Stats { speed: number; accel: number; grip: number; weight: number } // each 1..5
