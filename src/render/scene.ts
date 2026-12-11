import {
  BackSide,
  Box3,
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  Color,
  ConeGeometry,
  DirectionalLight,
  DoubleSide,
  Float32BufferAttribute,
  Fog,
  Group,
  HemisphereLight,
  InstancedMesh,
  MathUtils,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  NearestFilter,
  Object3D,
  PerspectiveCamera,
  PlaneGeometry,
  Quaternion,
  RingGeometry,
  Scene,
  SphereGeometry,
  SRGBColorSpace,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Character } from '../game/characters';
import { KART } from '../game/kart';
import type { RaceState } from '../game/race';
import { SPECIALS } from '../game/specials';
import type { Track } from '../game/track';
import type { Vec2 } from '../game/types';
import { buildRacerModel, getSpinner } from './models';

/**
 * Game plane (x, z) -> Three.js world (x, y, -z). With this mapping the chase camera's screen-right
 * is the kart's right vector (cos h, -sin h), so steer +1 turns the kart to the right of the screen,
 * and Lava Temple seen from above keeps its layout (x right, z up).
 */
export function toWorld(x: number, z: number, y = 0, out = new Vector3()): Vector3 {
  return out.set(x, y, -z);
}
/** Model rotation.y for a game heading (models face +z at rotation 0; game forward = (sin h, cos h)). */
export const yawOf = (heading: number): number => Math.PI - heading;

const SMOOTH_TAU = 0.08; // s: rendered-position correction decay after bumps/rams
const CAM_BACK = 6;
const CAM_UP = 2.5;
const FOV = 68;
const FOV_BOOST = 8;
const SEG = 2; // m between track mesh rings
const ROAD_Y = 0;
const OFF_Y = -0.03;
const WALL_H = 0.9;
const LAVA_Y = -0.9;
const SPARK_MAX = 120;
const TRAIL_MAX = 80;
export const DRIFT_SPARK_COLORS = [0x3fb0ff, 0xff9a1f, 0xc24dff];

interface View {
  id: string;
  model: Group;
  spinner?: Object3D;
  ring: Mesh;
  ringMat: MeshBasicMaterial;
  kind: Character['special'];
  offset: Vec2; // rendered = interpolated sim + offset; decays to 0
  prev: Vec2; // sim position after the latest step
  /** Interpolation start: sim state before the latest step (shifted by any jump the offset absorbed). */
  from: Vec2;
  fromHeading: number;
  simHeading: number;
  driftYaw: number;
  turnRate: number;
  lastHeading: number;
}

// ---------- geometry helpers ----------

class Builder {
  pos: number[] = [];
  col: number[] = [];
  private c = new Color();
  /** Triangle, re-ordered so its face normal points up (for floor-like surfaces). */
  triUp(a: Vector3, b: Vector3, c: Vector3, color: number): void {
    const abx = b.x - a.x, abz = b.z - a.z, acx = c.x - a.x, acz = c.z - a.z;
    const ny = abz * acx - abx * acz; // y of (b-a) x (c-a)
    if (ny < 0) this.tri(a, c, b, color);
    else this.tri(a, b, c, color);
  }
  tri(a: Vector3, b: Vector3, c: Vector3, color: number): void {
    this.c.setHex(color);
    for (const v of [a, b, c]) {
      this.pos.push(v.x, v.y, v.z);
      this.col.push(this.c.r, this.c.g, this.c.b);
    }
  }
  quadUp(a: Vector3, b: Vector3, c: Vector3, d: Vector3, color: number): void {
    // a-b on ring i, c-d on ring i+1 (same sides)
    this.triUp(a, b, c, color);
    this.triUp(b, d, c, color);
  }
  quad(a: Vector3, b: Vector3, c: Vector3, d: Vector3, color: number): void {
    this.tri(a, b, c, color);
    this.tri(b, d, c, color);
  }
  geometry(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new Float32BufferAttribute(this.col, 3));
    g.computeVertexNormals();
    return g;
  }
}

function colorize(g: BufferGeometry, hex: number): BufferGeometry {
  const geo = g.index ? g.toNonIndexed() : g;
  const n = geo.attributes.position.count;
  const c = new Color(hex);
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) arr.set([c.r, c.g, c.b], i * 3);
  geo.setAttribute('color', new Float32BufferAttribute(arr, 3));
  geo.deleteAttribute('uv');
  geo.deleteAttribute('normal');
  return geo;
}

function box(w: number, h: number, d: number, at: Vector3, yaw: number, hex: number): BufferGeometry {
  const g = new BoxGeometry(w, h, d);
  g.rotateY(yaw);
  g.translate(at.x, at.y + h / 2, at.z);
  return colorize(g, hex);
}

function blobTexture(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(32, 32, 4, 32, 32, 32);
  grad.addColorStop(0, 'rgba(0,0,0,0.65)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

function checkerTexture(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 2;
  const g = c.getContext('2d')!;
  for (let i = 0; i < 16; i++)
    for (let j = 0; j < 2; j++) {
      g.fillStyle = (i + j) % 2 ? '#111' : '#f4f4f4';
      g.fillRect(i, j, 1, 1);
    }
  const t = new CanvasTexture(c);
  t.magFilter = NearestFilter;
  t.minFilter = NearestFilter;
  t.colorSpace = SRGBColorSpace;
  return t;
}

// ---------- scene ----------

export class RaceScene {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(FOV, 1, 0.1, 900);
  private views = new Map<string, View>();
  private racersGroup = new Group();
  private sparks: InstancedMesh;
  private trail: InstancedMesh;
  private blobs: InstancedMesh;
  private lavaMat: MeshBasicMaterial;
  private camHeading = 0;
  private camPos = new Vector3();
  private snapCam = true;
  private time = 0;
  private jumpS: number;
  private tmp = new Vector3();
  private tmp2 = new Vector3();
  private m4 = new Matrix4();
  private q = new Quaternion();
  private up = new Vector3(0, 1, 0);
  private ringGeo = new RingGeometry(0.82, 1, 40);
  /** White down-pointing marker floating over the player's kart (one draw call). */
  private marker: Mesh;
  private markerY = 2.2;
  private playerId: string | null = null;
  private center: Vec2 = { x: 0, z: 0 };
  private radius = 100;

  constructor(private track: Track) {
    const s = this.scene;
    s.background = new Color(0x3a1626);
    s.fog = new Fog(0x6a2a22, 90, 360);
    s.add(new HemisphereLight(0xffe2c8, 0x5a2a2a, 1.7));
    const sun = new DirectionalLight(0xffe0b0, 1.6);
    sun.position.set(-60, 120, 40);
    s.add(sun);

    this.jumpS = track.project({ x: -20, z: 0 }).s;
    this.buildSky();
    this.buildTrack();
    this.lavaMat = this.buildLava();
    this.buildProps();

    s.add(this.racersGroup);

    const markerGeo = new ConeGeometry(0.34, 0.6, 4);
    markerGeo.rotateX(Math.PI); // tip down
    this.marker = new Mesh(markerGeo, new MeshBasicMaterial({ color: 0xffffff, fog: false }));
    this.marker.visible = false;

    const blobMat = new MeshBasicMaterial({ map: blobTexture(), transparent: true, depthWrite: false });
    const blobGeo = new PlaneGeometry(2.3, 3.0);
    blobGeo.rotateX(-Math.PI / 2);
    this.blobs = new InstancedMesh(blobGeo, blobMat, 8);
    this.blobs.count = 0;
    this.blobs.frustumCulled = false;
    this.blobs.renderOrder = 1;
    s.add(this.blobs);

    this.sparks = new InstancedMesh(new BoxGeometry(0.14, 0.14, 0.14), new MeshBasicMaterial({ color: 0xffffff }), SPARK_MAX);
    this.sparks.count = 0;
    this.sparks.frustumCulled = false;
    this.sparks.setColorAt(0, new Color());
    s.add(this.sparks);

    this.trail = new InstancedMesh(new BoxGeometry(0.5, 0.5, 0.5), new MeshBasicMaterial({ color: 0xffffff }), TRAIL_MAX);
    this.trail.count = 0;
    this.trail.frustumCulled = false;
    this.trail.setColorAt(0, new Color());
    s.add(this.trail);
  }

  private buildSky(): void {
    const g = new SphereGeometry(700, 16, 10);
    const pos = g.attributes.position;
    const col = new Float32Array(pos.count * 3);
    const top = new Color(0x1a0d2c), mid = new Color(0x7a2a2c), low = new Color(0xc0502a);
    const c = new Color();
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i) / 700;
      if (y > 0.15) c.copy(mid).lerp(top, Math.min(1, (y - 0.15) / 0.6));
      else c.copy(low).lerp(mid, Math.max(0, (y + 0.1) / 0.25));
      col.set([c.r, c.g, c.b], i * 3);
    }
    g.setAttribute('color', new Float32BufferAttribute(col, 3));
    const sky = new Mesh(g, new MeshBasicMaterial({ vertexColors: true, side: BackSide, fog: false, depthWrite: false }));
    sky.renderOrder = -1;
    sky.frustumCulled = false;
    sky.onBeforeRender = (_r, _s, cam) => sky.position.copy(cam.position);
    this.scene.add(sky);
  }

  /** Signed curvature (1/m, + = turning left) smoothed over a few metres. */
  private curvature(s: number): number {
    const a = this.track.sample(s - 4).tangent, b = this.track.sample(s + 4).tangent;
    const ang = Math.atan2(a.x * b.z - a.z * b.x, a.x * b.x + a.z * b.z);
    // Left normal n = (-tz, tx); dT . n > 0 means the centre of curvature is on the left.
    const n = { x: -a.z, z: a.x };
    const sign = Math.sign((b.x - a.x) * n.x + (b.z - a.z) * n.z) || 0;
    return (sign * Math.abs(ang)) / 8;
  }

  private buildTrack(): void {
    const t = this.track;
    const hw = t.def.width / 2;
    const ow = hw + t.def.offroadWidth;
    const n = Math.ceil(t.length / SEG);
    const ds = t.length / n;
    type Ring = { c: Vec2; nrm: Vec2; maxL: number; maxR: number };
    const rings: Ring[] = [];
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (let i = 0; i <= n; i++) {
      const s = i * ds;
      const { pos, tangent } = t.sample(s);
      const k = this.curvature(s);
      // Keep the inside edge from folding over on tight turns (hairpin radius ~12 m).
      const lim = Math.abs(k) > 1e-6 ? 0.9 / Math.abs(k) : Infinity;
      rings.push({ c: pos, nrm: { x: -tangent.z, z: tangent.x }, maxL: k > 0 ? lim : Infinity, maxR: k < 0 ? lim : Infinity });
      minX = Math.min(minX, pos.x); maxX = Math.max(maxX, pos.x);
      minZ = Math.min(minZ, pos.z); maxZ = Math.max(maxZ, pos.z);
    }
    this.center = { x: (minX + maxX) / 2, z: (minZ + maxZ) / 2 };
    this.radius = Math.max(maxX - minX, maxZ - minZ) / 2;
    const at = (r: Ring, lat: number, y: number): Vector3 => {
      const l = lat > 0 ? Math.min(lat, r.maxL) : -Math.min(-lat, r.maxR);
      return toWorld(r.c.x + r.nrm.x * l, r.c.z + r.nrm.z * l, y);
    };

    const road = new Builder();
    const off = new Builder();
    const wall = new Builder();
    const KERB = 0.9;
    for (let i = 0; i < n; i++) {
      const a = rings[i], b = rings[i + 1];
      const stripe = i % 2 === 0;
      const asphalt = i % 8 < 4 ? 0x5b5662 : 0x57525e;
      // Road: kerb | asphalt | kerb (lateral + = left)
      road.quadUp(at(a, hw, ROAD_Y), at(a, hw - KERB, ROAD_Y), at(b, hw, ROAD_Y), at(b, hw - KERB, ROAD_Y), stripe ? 0xd8322a : 0xf2ede4);
      road.quadUp(at(a, hw - KERB, ROAD_Y), at(a, -hw + KERB, ROAD_Y), at(b, hw - KERB, ROAD_Y), at(b, -hw + KERB, ROAD_Y), asphalt);
      road.quadUp(at(a, -hw + KERB, ROAD_Y), at(a, -hw, ROAD_Y), at(b, -hw + KERB, ROAD_Y), at(b, -hw, ROAD_Y), stripe ? 0xd8322a : 0xf2ede4);
      // Centre dashes.
      if (i % 4 === 0)
        road.quadUp(at(a, 0.15, ROAD_Y + 0.01), at(a, -0.15, ROAD_Y + 0.01), at(b, 0.15, ROAD_Y + 0.01), at(b, -0.15, ROAD_Y + 0.01), 0xb8b0a0);
      // Offroad: volcanic gravel both sides.
      const g1 = i % 3 === 0 ? 0x3d2b27 : 0x45312b;
      off.quadUp(at(a, ow, OFF_Y), at(a, hw, OFF_Y), at(b, ow, OFF_Y), at(b, hw, OFF_Y), g1);
      off.quadUp(at(a, -hw, OFF_Y), at(a, -ow, OFF_Y), at(b, -hw, OFF_Y), at(b, -ow, OFF_Y), g1);
      // Low temple walls at the offroad edge, dropping into the lava behind.
      const stone = i % 6 < 3 ? 0x8c7a66 : 0x7d6b58;
      for (const side of [1, -1]) {
        const e = ow * side, o = (ow + 0.8) * side;
        wall.quad(at(a, e, OFF_Y), at(a, e, WALL_H), at(b, e, OFF_Y), at(b, e, WALL_H), stone);
        wall.quad(at(a, e, WALL_H), at(a, o, WALL_H), at(b, e, WALL_H), at(b, o, WALL_H), 0xa89478);
        wall.quad(at(a, o, WALL_H), at(a, o, LAVA_Y), at(b, o, WALL_H), at(b, o, LAVA_Y), 0x5e4c3e);
      }
    }
    const lam = (side = DoubleSide) => new MeshLambertMaterial({ vertexColors: true, flatShading: true, side });
    const roadMesh = new Mesh(road.geometry(), lam());
    const offMesh = new Mesh(off.geometry(), lam());
    const wallMesh = new Mesh(wall.geometry(), lam());
    roadMesh.renderOrder = 0;
    this.scene.add(roadMesh, offMesh, wallMesh);

    // Start/finish line (checkered) at s = 0.
    const { pos, tangent } = t.sample(0);
    const line = new Mesh(new PlaneGeometry(t.def.width, 1.6), new MeshBasicMaterial({ map: checkerTexture() }));
    line.rotation.set(-Math.PI / 2, yawOf(Math.atan2(tangent.x, tangent.z)), 0, 'YXZ');
    line.position.copy(toWorld(pos.x, pos.z, ROAD_Y + 0.02));
    this.scene.add(line);
  }

  private buildLava(): MeshBasicMaterial {
    const size = this.radius * 2 + 500;
    const g = new PlaneGeometry(size, size, 48, 48);
    g.rotateX(-Math.PI / 2);
    const pos = g.attributes.position;
    const col = new Float32Array(pos.count * 3);
    const c = new Color();
    const a = new Color(0xff4a12), b = new Color(0xffb02a), d = new Color(0xb81e0c);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      const w = Math.sin(x * 0.07) * Math.cos(z * 0.05) + Math.sin((x + z) * 0.031);
      if (w > 0.8) c.copy(a).lerp(b, Math.min(1, (w - 0.8) / 0.8));
      else c.copy(d).lerp(a, Math.max(0, (w + 1.2) / 2));
      col.set([c.r, c.g, c.b], i * 3);
    }
    g.setAttribute('color', new Float32BufferAttribute(col, 3));
    const mat = new MeshBasicMaterial({ vertexColors: true });
    const lava = new Mesh(g, mat);
    lava.position.copy(toWorld(this.center.x, this.center.z, LAVA_Y));
    this.scene.add(lava);
    return mat;
  }

  /** Clear of all track (centre line further than `r` + road/offroad half width). */
  private clear(p: Vec2, r: number): boolean {
    return Math.abs(this.track.project(p).lateral) > r + this.track.def.width / 2 + this.track.def.offroadWidth + 1.5;
  }

  private buildProps(): void {
    const t = this.track;
    const stone: BufferGeometry[] = [];
    const glow: BufferGeometry[] = [];
    const ow = t.def.width / 2 + t.def.offroadWidth;
    const flame = (p: Vector3) => {
      const f = new ConeGeometry(0.45, 1.3, 5);
      f.translate(p.x, p.y + 0.65, p.z);
      glow.push(colorize(f, 0xffc23a));
    };
    const pillar = (p: Vec2, yaw: number, h: number) => {
      const w = toWorld(p.x, p.z, LAVA_Y);
      stone.push(box(1.6, h - LAVA_Y, 1.6, w, yaw, 0x9a866e));
      stone.push(box(2.2, 0.5, 2.2, toWorld(p.x, p.z, h - 0.1), yaw, 0xb39d80));
      // brazier
      stone.push(box(1.0, 0.35, 1.0, toWorld(p.x, p.z, h + 0.4), yaw, 0x3b2c26));
      flame(toWorld(p.x, p.z, h + 0.75));
    };

    // Torch pillars along both sides.
    for (let s = 10; s < t.length; s += 36) {
      const { pos, tangent } = t.sample(s);
      const nrm = { x: -tangent.z, z: tangent.x };
      for (const side of [1, -1]) {
        const lat = (ow + 3.2) * side;
        const p = { x: pos.x + nrm.x * lat, z: pos.z + nrm.z * lat };
        if (Math.abs(t.project(p).lateral) < ow + 2) continue;
        pillar(p, Math.atan2(tangent.x, tangent.z), 3.4 + ((s / 36) % 2) * 0.8);
      }
    }

    // Temple gate over the start line.
    {
      const { pos, tangent } = t.sample(0);
      const nrm = { x: -tangent.z, z: tangent.x };
      const yaw = yawOf(Math.atan2(tangent.x, tangent.z));
      const span = ow + 1.5;
      for (const side of [1, -1]) {
        const p = { x: pos.x + nrm.x * span * side, z: pos.z + nrm.z * span * side };
        stone.push(box(2.4, 8.5 - LAVA_Y, 2.4, toWorld(p.x, p.z, LAVA_Y), yaw, 0x9a866e));
        flame(toWorld(p.x, p.z, 8.5));
      }
      const c = toWorld(pos.x, pos.z, 7.2);
      stone.push(box(span * 2 + 3, 1.4, 2.0, c, yaw, 0xb39d80));
      // Hanging banner strip in hot orange.
      stone.push(box(span * 1.2, 0.9, 0.3, toWorld(pos.x, pos.z, 6.3), yaw, 0xe8742a));
    }

    // Stepped temple pyramid in the infield and a few ruined blocks; only where clear of the track.
    const spots: [Vec2, number][] = [
      [{ x: -110, z: 70 }, 22],
      [{ x: 60, z: 34 }, 12],
      [{ x: -160, z: 70 }, 10],
      [{ x: 0, z: 40 }, 9],
    ];
    for (const [p, r] of spots) {
      if (!this.clear(p, r)) continue;
      const steps = Math.max(3, Math.round(r / 3));
      for (let k = 0; k < steps; k++) {
        const w = r * 2 * (1 - k / (steps + 1));
        stone.push(box(w, 2.2, w, toWorld(p.x, p.z, LAVA_Y + k * 2.2), 0.3, k % 2 ? 0x8a765f : 0x9e8a70));
      }
      const topY = LAVA_Y + steps * 2.2;
      flame(toWorld(p.x, p.z, topY));
    }

    // Distant volcanoes for the skyline.
    for (const [x, z, r, h] of [
      [-20, 330, 120, 110],
      [300, 120, 90, 80],
      [-380, 40, 110, 95],
      [-60, -260, 100, 70],
    ] as const) {
      const v = new ConeGeometry(r, h, 9, 1, true);
      v.translate(0, h / 2, 0);
      const w = toWorld(x, z, LAVA_Y);
      v.translate(w.x, w.y, w.z);
      stone.push(colorize(v, 0x3a2626));
      const cap = new ConeGeometry(r * 0.18, h * 0.12, 9);
      cap.translate(w.x, w.y + h * 0.95, w.z);
      glow.push(colorize(cap, 0xff6a1e));
    }

    // Jump ramp across the road on the long straight, with yellow chevrons.
    {
      const b = new Builder();
      const hw = t.def.width / 2 - 0.9;
      const ringAt = (s: number, y: number, lat: number) => {
        const { pos, tangent } = t.sample(s);
        return toWorld(pos.x - tangent.z * lat, pos.z + tangent.x * lat, y);
      };
      const s0 = this.jumpS - 5, s1 = this.jumpS;
      const N = 5;
      for (let i = 0; i < N; i++) {
        const sa = s0 + ((s1 - s0) * i) / N, sb = s0 + ((s1 - s0) * (i + 1)) / N;
        const ya = (0.55 * i) / N, yb = (0.55 * (i + 1)) / N;
        b.quadUp(ringAt(sa, ya + 0.02, hw), ringAt(sa, ya + 0.02, -hw), ringAt(sb, yb + 0.02, hw), ringAt(sb, yb + 0.02, -hw), i % 2 ? 0xffc21a : 0x2b2420);
      }
      // ramp front face
      b.quad(ringAt(s1, 0, hw), ringAt(s1, 0.57, hw), ringAt(s1, 0, -hw), ringAt(s1, 0.57, -hw), 0x2b2420);
      stone.push(b.geometry());
    }

    const stoneGeo = mergeGeometries(stone.map((g) => { if (!g.attributes.normal) g.computeVertexNormals(); return g; }));
    this.scene.add(new Mesh(stoneGeo, new MeshLambertMaterial({ vertexColors: true, flatShading: true })));
    const glowGeo = mergeGeometries(glow);
    this.scene.add(new Mesh(glowGeo, new MeshBasicMaterial({ vertexColors: true })));
  }

  // ---------- racers ----------

  setRacers(race: RaceState, chars: Character[]): void {
    this.clearRacers();
    for (const r of race.racers) {
      const c = chars.find((x) => x.id === r.characterId)!;
      const model = buildRacerModel(c);
      model.rotation.order = 'YXZ';
      const ringMat = new MeshBasicMaterial({
        color: c.special === 'waveSurge' ? 0x5fe8d0 : c.special === 'ram' ? 0xffc04a : 0xff8a2a,
        transparent: true,
        opacity: 0.8,
        depthWrite: false,
        side: DoubleSide,
      });
      const ring = new Mesh(this.ringGeo, ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.visible = false;
      this.racersGroup.add(model, ring);
      if (r.isPlayer) {
        this.playerId = r.id;
        this.markerY = new Box3().setFromObject(model).max.y + 0.55;
      }
      this.views.set(r.id, {
        id: r.id,
        model,
        spinner: getSpinner(model),
        ring,
        ringMat,
        kind: c.special,
        offset: { x: 0, z: 0 },
        prev: { ...r.kart.pos },
        from: { ...r.kart.pos },
        fromHeading: r.kart.heading,
        simHeading: r.kart.heading,
        driftYaw: 0,
        turnRate: 0,
        lastHeading: r.kart.heading,
      });
    }
    this.marker.visible = this.playerId !== null;
    this.racersGroup.add(this.marker);
    this.snapCam = true;
  }

  clearRacers(): void {
    // Model geometry/materials are shared caches: only detach, never dispose.
    for (const v of this.views.values()) v.ringMat.dispose();
    this.racersGroup.clear();
    this.views.clear();
    this.playerId = null;
    this.marker.visible = false;
    this.sparks.count = 0;
    this.trail.count = 0;
    this.blobs.count = 0;
  }

  /**
   * Call after every simulation step. Any displacement the kart's own motion does not explain
   * (bumps, rams, wave pushes, wall clamps) is absorbed into a render offset that decays smoothly.
   */
  afterStep(race: RaceState, dt: number): void {
    for (const r of race.racers) {
      const v = this.views.get(r.id);
      if (!v) continue;
      const k = r.kart;
      const ex = v.prev.x + Math.sin(k.heading) * k.speed * dt;
      const ez = v.prev.z + Math.cos(k.heading) * k.speed * dt;
      const dx = k.pos.x - ex, dz = k.pos.z - ez;
      v.from = { ...v.prev };
      if (dx * dx + dz * dz > 0.0025) {
        v.offset.x -= dx;
        v.offset.z -= dz;
        // Shift the interpolation start by the same jump so interpolation + offset stay continuous.
        v.from.x += dx;
        v.from.z += dz;
      }
      v.prev = { ...k.pos };
      v.fromHeading = v.simHeading;
      v.simHeading = k.heading;
    }
  }

  /** Visual height for the jump on the long straight (render only). */
  private jumpHeight(p: Vec2): number {
    const pr = this.track.project(p);
    if (Math.abs(pr.lateral) > this.track.def.width / 2 - 0.9) return 0;
    let d = pr.s - this.jumpS;
    if (d > this.track.length / 2) d -= this.track.length;
    if (d < -this.track.length / 2) d += this.track.length;
    if (d >= -5 && d < 0) return (0.55 * (d + 5)) / 5;
    if (d >= 0 && d < 15) {
      const u = d / 15;
      return 0.55 * (1 - u) + 4 * 1.3 * u * (1 - u);
    }
    return 0;
  }

  /**
   * `alpha` (0..1, from the fixed-step loop) interpolates each kart between its state before and
   * after the latest simulation step; the bump-smoothing offset is added on top.
   */
  update(race: RaceState, dt: number, focusId: string | null, alpha = 1): void {
    this.time += dt;
    const decay = Math.exp(-dt / SMOOTH_TAU);
    let sparkN = 0, trailN = 0, blobN = 0;
    const col = new Color();
    let focusPos: Vector3 | null = null;
    let focusHeading = 0;
    let focusBoost = false;
    for (const r of race.racers) {
      const v = this.views.get(r.id);
      if (!v) continue;
      const k = r.kart;
      v.offset.x *= decay;
      v.offset.z *= decay;
      const a = Math.min(1, Math.max(0, alpha));
      const px = v.from.x + (k.pos.x - v.from.x) * a + v.offset.x;
      const pz = v.from.z + (k.pos.z - v.from.z) * a + v.offset.z;
      const heading = v.fromHeading + Math.atan2(Math.sin(k.heading - v.fromHeading), Math.cos(k.heading - v.fromHeading)) * a;
      const jy = this.jumpHeight({ x: px, z: pz });

      const dh = Math.atan2(Math.sin(heading - v.lastHeading), Math.cos(heading - v.lastHeading));
      v.lastHeading = heading;
      if (dt > 0) v.turnRate += (dh / dt - v.turnRate) * Math.min(1, dt * 8);
      const targetDrift = k.drifting ? k.driftDir * 0.38 : 0;
      v.driftYaw += (targetDrift - v.driftYaw) * Math.min(1, dt * 10);

      const m = v.model;
      toWorld(px, pz, jy, m.position);
      m.rotation.y = yawOf(heading + v.driftYaw);
      m.rotation.z = MathUtils.clamp(-v.turnRate * 0.06, -0.12, 0.12);
      m.rotation.x = jy > 0.6 ? -0.08 : 0;
      if (v.spinner) v.spinner.rotation.y += dt * (3 + Math.abs(k.speed) * 0.3);

      // Blob shadow.
      if (blobN < 8) {
        this.q.setFromAxisAngle(this.up, yawOf(heading));
        this.m4.compose(toWorld(px, pz, 0.04, this.tmp), this.q, this.tmp2.set(1, 1, 1));
        this.blobs.setMatrixAt(blobN++, this.m4);
      }

      // Local -> world helper for effects at the kart.
      const yaw = yawOf(heading + v.driftYaw);
      const cy = Math.cos(yaw), sy = Math.sin(yaw);
      const local = (lx: number, ly: number, lz: number, out: Vector3) =>
        out.set(m.position.x + lx * cy + lz * sy, m.position.y + ly, m.position.z - lx * sy + lz * cy);

      // Drift sparks: colour by charge level.
      if (k.drifting) {
        let level = -1;
        for (let i = 0; i < KART.driftLevels.length; i++) if (k.driftCharge >= KART.driftLevels[i]) level = i;
        const hex = level < 0 ? 0xfff2d0 : DRIFT_SPARK_COLORS[level];
        const per = level < 0 ? 2 : 4 + level * 2;
        for (const side of [-1, 1]) {
          for (let j = 0; j < per && sparkN < SPARK_MAX; j++) {
            local(side * 0.75 + (Math.random() - 0.5) * 0.3, 0.1 + Math.random() * 0.4, -0.9 - Math.random() * 0.8, this.tmp);
            const sc = (level < 0 ? 0.6 : 1 + level * 0.25) * (0.5 + Math.random());
            this.m4.makeScale(sc, sc, sc).setPosition(this.tmp);
            this.sparks.setMatrixAt(sparkN, this.m4);
            this.sparks.setColorAt(sparkN, col.setHex(hex));
            sparkN++;
          }
        }
      }
      // Boost flames.
      if (k.boostTime > 0) {
        for (let j = 0; j < 6 && sparkN < SPARK_MAX; j++) {
          local((Math.random() - 0.5) * 0.5, 0.35 + Math.random() * 0.3, -1.1 - j * 0.25, this.tmp);
          const sc = 2.2 - j * 0.3 + Math.random() * 0.5;
          this.m4.makeScale(sc, sc, sc).setPosition(this.tmp);
          this.sparks.setMatrixAt(sparkN, this.m4);
          this.sparks.setColorAt(sparkN, col.setHex(j < 2 ? 0xfff0a0 : 0xff7a1a));
          sparkN++;
        }
      }
      // Spark trail (Ember Vale's special).
      for (const p of r.special.trail) {
        if (trailN >= TRAIL_MAX) break;
        const life = 1 - p.age / SPECIALS.sparkTrail.duration;
        const sc = 0.4 + 0.8 * life * (0.8 + 0.4 * Math.random());
        this.m4.makeRotationY(p.age * 7 + trailN).scale(this.tmp2.set(sc, sc, sc)).setPosition(toWorld(p.pos.x, p.pos.z, 0.3, this.tmp));
        this.trail.setMatrixAt(trailN, this.m4);
        this.trail.setColorAt(trailN, col.setHex(Math.random() < 0.5 ? 0xffd040 : 0xff6a1a));
        trailN++;
      }
      // Wave surge / ram ring.
      if (r.special.active > 0 && v.kind !== 'sparkTrail') {
        const dur = SPECIALS[v.kind].duration;
        const u = 1 - r.special.active / dur;
        const rad = v.kind === 'waveSurge' ? 1 + (SPECIALS.waveSurge.radius - 1) * u : 1.6 + 0.25 * Math.sin(this.time * 30);
        v.ring.visible = true;
        v.ring.scale.set(rad, rad, rad);
        toWorld(px, pz, 0.25 + jy, v.ring.position);
        v.ringMat.opacity = 0.85 * (v.kind === 'waveSurge' ? 1 - u * 0.7 : 1);
      } else v.ring.visible = false;

      if (r.id === this.playerId) {
        toWorld(px, pz, this.markerY + jy + 0.12 * Math.sin(this.time * 4), this.marker.position);
        this.marker.rotation.y = this.time * 2;
      }

      if (r.id === focusId) {
        focusPos = m.position.clone();
        focusPos.y = jy * 0.6;
        focusHeading = heading;
        focusBoost = k.boostTime > 0;
      }
    }
    this.sparks.count = sparkN;
    this.sparks.instanceMatrix.needsUpdate = true;
    if (this.sparks.instanceColor) this.sparks.instanceColor.needsUpdate = true;
    this.trail.count = trailN;
    this.trail.instanceMatrix.needsUpdate = true;
    if (this.trail.instanceColor) this.trail.instanceColor.needsUpdate = true;
    this.blobs.count = blobN;
    this.blobs.instanceMatrix.needsUpdate = true;

    const pulse = 0.9 + 0.1 * Math.sin(this.time * 1.7);
    this.lavaMat.color.setRGB(pulse, pulse, pulse);

    if (focusPos) this.chase(focusPos, focusHeading, focusBoost, dt);
  }

  private chase(p: Vector3, heading: number, boost: boolean, dt: number): void {
    const cam = this.camera;
    if (this.snapCam) {
      this.camHeading = heading;
    } else {
      const d = Math.atan2(Math.sin(heading - this.camHeading), Math.cos(heading - this.camHeading));
      this.camHeading += d * Math.min(1, dt * 5);
    }
    const fx = Math.sin(this.camHeading), fz = Math.cos(this.camHeading);
    const want = toWorld(p.x - fx * CAM_BACK, -p.z - fz * CAM_BACK, p.y + CAM_UP, this.tmp);
    // (p is already in world space; convert its z back to game z for the offset above)
    if (this.snapCam) this.camPos.copy(want);
    else this.camPos.lerp(want, Math.min(1, dt * 12));
    this.snapCam = false;
    cam.position.copy(this.camPos);
    const look = toWorld(p.x + fx * 5, -p.z + fz * 5, p.y + 1.0, this.tmp2);
    cam.lookAt(look);
    const fov = FOV + (boost ? FOV_BOOST : 0);
    cam.fov += (fov - cam.fov) * Math.min(1, dt * 4);
    cam.updateProjectionMatrix();
  }

  /** Slow flyover for menus. */
  orbit(dt: number): void {
    this.time += dt;
    const a = this.time * 0.06;
    const r = this.radius * 1.15;
    const cam = this.camera;
    cam.position.copy(toWorld(this.center.x + Math.cos(a) * r, this.center.z + Math.sin(a) * r, 70));
    cam.lookAt(toWorld(this.center.x, this.center.z, 0));
    cam.fov = FOV;
    cam.updateProjectionMatrix();
    const pulse = 0.9 + 0.1 * Math.sin(this.time * 1.7);
    this.lavaMat.color.setRGB(pulse, pulse, pulse);
  }

  resize(w: number, h: number): void {
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
  }
}
