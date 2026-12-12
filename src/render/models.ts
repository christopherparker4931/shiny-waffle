import {
  AmbientLight,
  BoxGeometry,
  BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DirectionalLight,
  ExtrudeGeometry,
  Group,
  HemisphereLight,
  IcosahedronGeometry,
  Material,
  Matrix4,
  Mesh,
  MeshLambertMaterial,
  Object3D,
  PerspectiveCamera,
  Scene,
  Shape,
  SphereGeometry,
  Vector3,
  WebGLRenderer,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Character } from '../game/characters';

// Model space: forward = +z, up = +y, wheels touch y = 0.
// Footprint about 1.6 m long and 1.2 m wide (physics radius 1.2 m).

// ---- Shared unit geometries (scaled per mesh, never mutated) ----
const BOX = new BoxGeometry(1, 1, 1);
const CYL = new CylinderGeometry(0.5, 0.5, 1, 8);
const CYL6 = new CylinderGeometry(0.5, 0.5, 1, 6);
const CONE = new ConeGeometry(0.5, 1, 6);
const CONE4 = new ConeGeometry(0.5, 1, 4);
const BALL = new IcosahedronGeometry(0.5, 1);
const GEM = new IcosahedronGeometry(0.5, 0);
const DOME = new SphereGeometry(0.5, 10, 4, 0, Math.PI * 2, 0, Math.PI / 2);
const finShape = new Shape();
finShape.moveTo(0, 0);
finShape.lineTo(1, 0);
finShape.lineTo(0, 1);
finShape.closePath();
// Right-angled triangle in the x/y plane, 1 unit thick in z, centred on z.
const FIN = new ExtrudeGeometry(finShape, { depth: 1, bevelEnabled: false });
FIN.translate(0, 0, -0.5);

// ---- Shared materials, cached by colour (and glow) ----
const materialCache = new Map<string, MeshLambertMaterial>();
function mat(hex: string, glow = false): MeshLambertMaterial {
  const key = hex + (glow ? ':glow' : '');
  let m = materialCache.get(key);
  if (!m) {
    m = new MeshLambertMaterial({ color: hex, flatShading: true });
    if (glow) {
      m.emissive = new Color(hex);
      m.emissiveIntensity = 0.85;
    }
    materialCache.set(key, m);
  }
  return m;
}

type V3 = [number, number, number];

const HEAD_ANCHOR = 'headAnchor';
const SPINNER = 'spinner';

/** Named marker at the front of the face (+z side of the head). */
function headAnchor(g: Group, x: number, y: number, z: number): void {
  const a = new Object3D();
  a.name = HEAD_ANCHOR;
  a.position.set(x, y, z);
  g.add(a);
}

function part(
  parent: Object3D,
  geo: BufferGeometry,
  m: Material,
  pos: V3,
  scale: V3 = [1, 1, 1],
  rot: V3 = [0, 0, 0],
): Mesh {
  const mesh = new Mesh(geo, m);
  mesh.position.set(...pos);
  mesh.scale.set(...scale);
  mesh.rotation.set(...rot);
  parent.add(mesh);
  return mesh;
}

/** Four chunky wheels. Front axle at +zf, rear at -zr. */
function wheels(g: Group, tyre: Material, hub: Material, r = 0.24, zf = 0.52, zr = 0.5, x = 0.5): void {
  for (const [wx, wz] of [[x, zf], [-x, zf], [x, -zr], [-x, -zr]] as const) {
    part(g, CYL, tyre, [wx, r, wz], [r * 2, 0.22, r * 2], [0, 0, Math.PI / 2]);
    part(g, CYL6, hub, [wx + Math.sign(wx) * 0.115, r, wz], [r * 0.9, 0.02, r * 0.9], [0, 0, Math.PI / 2]);
  }
}

// ---------------- Faces ----------------
// Chunky oversized head with a flattened skin face plate facing +z, so the face reads small on a phone.
const HEAD_W = 0.62;

/**
 * Head ball + face plate + two dark eyes. Returns the z of the face front.
 * `eyeH` lets a character have calm (thin) or wide eyes.
 */
function head(g: Group, skin: Material, eye: Material, cx: number, cy: number, cz: number, eyeH = 0.11): number {
  part(g, BALL, skin, [cx, cy, cz], [HEAD_W, HEAD_W * 1.02, HEAD_W * 0.9]);
  const front = cz + 0.26;
  part(g, BOX, skin, [cx, cy - 0.03, front - 0.06], [0.36, 0.3, 0.12]);
  for (const s of [1, -1]) {
    part(g, BOX, eye, [cx + s * 0.095, cy + 0.03, front + 0.005], [0.085, eyeH, 0.03]);
  }
  return front;
}

// ---------------- Ember Vale: forge-smith ninja ----------------
function buildEmberVale(c: Character): Group {
  const g = new Group();
  const orange = mat(c.colors.primary);
  const charcoal = mat(c.colors.secondary);
  const skin = mat('#eab896');
  const leather = mat('#6e4127');
  const brass = mat('#c9a03c');
  const glow = mat('#ff4b2b', true);

  wheels(g, charcoal, brass);

  // Anvil kart: wide orange top on a narrow waist, horn pointing forward.
  part(g, BOX, charcoal, [0, 0.28, -0.05], [0.9, 0.18, 1.2]);
  part(g, BOX, charcoal, [0, 0.43, -0.05], [0.55, 0.16, 0.8]);
  part(g, BOX, orange, [0, 0.62, -0.08], [1.1, 0.24, 1.15]);
  part(g, CONE4, orange, [0, 0.64, 0.74], [0.42, 0.55, 0.3], [Math.PI / 2, Math.PI / 4, 0]);
  part(g, BOX, orange, [0, 0.66, -0.72], [0.5, 0.16, 0.2]);

  // Chimney exhaust with glowing coals and a few sparks.
  part(g, CYL, charcoal, [-0.42, 1.05, -0.62], [0.2, 0.8, 0.2]);
  part(g, CYL, brass, [-0.42, 1.48, -0.62], [0.3, 0.1, 0.3]);
  part(g, CYL, glow, [-0.42, 1.54, -0.62], [0.22, 0.04, 0.22]);
  for (const [x, y, z] of [[-0.38, 1.7, -0.66], [-0.5, 1.82, -0.6], [-0.36, 1.94, -0.7]] as const) {
    part(g, GEM, glow, [x, y, z], [0.07, 0.07, 0.07]);
  }

  // Driver: orange wrap, leather apron with brass buckle, bare forearms.
  part(g, BOX, orange, [0, 1.02, -0.16], [0.5, 0.5, 0.34]);
  part(g, BOX, charcoal, [0, 1.02, -0.16], [0.08, 0.52, 0.36], [0, 0, 0.6]);
  part(g, BOX, leather, [0, 0.96, 0.02], [0.42, 0.52, 0.04]);
  part(g, BOX, leather, [0, 1.16, -0.15], [0.52, 0.06, 0.36]);
  part(g, BOX, brass, [0, 1.16, 0.03], [0.1, 0.08, 0.03]);
  for (const s of [1, -1]) {
    part(g, BOX, orange, [s * 0.31, 1.12, -0.12], [0.16, 0.2, 0.2]);
    part(g, BOX, skin, [s * 0.27, 0.98, 0.12], [0.13, 0.12, 0.38], [0.35, 0, 0]);
  }
  part(g, CYL, charcoal, [0, 0.92, 0.32], [0.36, 0.04, 0.36], [1.1, 0, 0]);

  // Charcoal neck scarf with a tail streaming back.
  part(g, CYL, charcoal, [0, 1.28, -0.14], [0.44, 0.1, 0.4]);
  part(g, BOX, charcoal, [0.12, 1.2, -0.42], [0.1, 0.24, 0.05], [0.5, 0, 0.2]);

  // Short orange cape with a glowing hem, flaring back from the shoulders.
  part(g, BOX, orange, [0, 1.0, -0.38], [0.56, 0.5, 0.05], [0.3, 0, 0]);
  part(g, BOX, glow, [0, 0.761, -0.454], [0.58, 0.05, 0.07], [0.3, 0, 0]);

  // Hammer-blade slung across the back: leather haft, charcoal head, brass blade.
  const hammer = new Group();
  hammer.position.set(0.05, 1.22, -0.5);
  hammer.rotation.set(0, 0, -0.55);
  g.add(hammer);
  part(hammer, CYL, leather, [0, 0, 0], [0.08, 1.2, 0.08]);
  part(hammer, BOX, charcoal, [0, 0.66, 0], [0.34, 0.24, 0.24]);
  part(hammer, BOX, brass, [-0.2, 0.66, 0], [0.06, 0.28, 0.28]);
  part(hammer, CONE4, brass, [0.34, 0.66, 0], [0.34, 0.36, 0.06], [0, 0, -Math.PI / 2]);

  // Big head: grin, black hair with a top-knot tied by a red cord, goggles pushed up.
  const hx = 0, hy = 1.56, hz = -0.1;
  const front = head(g, skin, charcoal, hx, hy, hz);
  part(g, BOX, charcoal, [0, hy - 0.11, front + 0.005], [0.16, 0.035, 0.03]);
  for (const s of [1, -1]) {
    part(g, BOX, charcoal, [s * 0.09, hy - 0.09, front + 0.005], [0.05, 0.035, 0.03], [0, 0, s * 0.6]);
  }
  part(g, BALL, charcoal, [0, hy + 0.1, hz - 0.11], [0.66, 0.52, 0.6]);
  part(g, BALL, charcoal, [0, hy + 0.42, hz - 0.08], [0.26, 0.24, 0.26]);
  part(g, CYL, glow, [0, hy + 0.32, hz - 0.08], [0.17, 0.06, 0.17]);
  part(g, BOX, glow, [0.03, hy + 0.24, hz - 0.22], [0.04, 0.2, 0.03], [0.5, 0, 0.3]);
  part(g, CYL, leather, [0, hy + 0.18, hz], [0.62, 0.05, 0.58]);
  for (const s of [1, -1]) {
    part(g, CYL6, brass, [s * 0.12, hy + 0.2, hz + 0.25], [0.18, 0.07, 0.18], [Math.PI / 2 - 0.5, 0, 0]);
    part(g, CYL6, glow, [s * 0.12, hy + 0.205, hz + 0.28], [0.13, 0.02, 0.13], [Math.PI / 2 - 0.5, 0, 0]);
  }

  headAnchor(g, hx, hy, front);
  return g;
}

// ---------------- Tidecaller: sea ninja ----------------
function buildTidecaller(c: Character): Group {
  const g = new Group();
  const teal = mat(c.colors.primary);
  const coral = mat(c.colors.secondary);
  const sand = mat('#e8d2a0');
  const skin = mat('#7b4a2c');
  const dark = mat('#1a2426');

  wheels(g, dark, sand, 0.23);

  // Shell hull: a ribbed half-shell over a sand keel.
  part(g, BOX, sand, [0, 0.3, 0], [0.8, 0.12, 1.4]);
  part(g, DOME, teal, [0, 0.32, 0], [1.1, 0.9, 1.65]);
  for (const x of [-0.28, 0, 0.28]) {
    part(g, BOX, sand, [x, 0.64, 0.25], [0.06, 0.06, 0.7], [0.35, 0, 0]);
  }

  // Fins: two swept side fins and a tall tail fin at the back.
  for (const s of [1, -1]) {
    part(g, FIN, coral, [s * 0.5, 0.42, -0.2], [s * 0.42, 0.34, 0.05], [0, -s * Math.PI / 2 + s * 0.35, 0]);
  }
  part(g, FIN, coral, [0, 0.6, -0.88], [0.62, 0.78, 0.07], [0, -Math.PI / 2, 0]);

  // Driver: teal wrap with a sand wave pattern and belt.
  part(g, BOX, teal, [0, 1.0, -0.08], [0.54, 0.5, 0.34]);
  part(g, BOX, sand, [0, 0.8, -0.08], [0.56, 0.07, 0.36]);
  for (const row of [0.98, 1.1]) {
    for (let i = 0; i < 4; i++) {
      const s = i % 2 ? 1 : -1;
      part(g, BOX, sand, [-0.18 + i * 0.12, row, 0.095], [0.1, 0.03, 0.02], [0, 0, s * 0.6]);
    }
  }

  // Coral shoulder plates with spikes; teal forearms with coral fins.
  for (const s of [1, -1]) {
    part(g, GEM, coral, [s * 0.38, 1.22, -0.08], [0.42, 0.26, 0.42]);
    part(g, CONE, coral, [s * 0.5, 1.4, -0.06], [0.12, 0.28, 0.12], [0, 0, -s * 0.7]);
    part(g, CONE, coral, [s * 0.44, 1.36, -0.24], [0.1, 0.22, 0.1], [-0.5, 0, -s * 0.5]);
    part(g, BOX, teal, [s * 0.29, 0.97, 0.15], [0.14, 0.13, 0.38], [0.35, 0, 0]);
    part(g, BOX, skin, [s * 0.27, 0.9, 0.36], [0.11, 0.1, 0.1], [0.35, 0, 0]);
    part(g, FIN, coral, [s * 0.36, 1.0, 0.04], [0.04, 0.2, 0.26], [0.35, Math.PI, 0]);
  }
  part(g, CYL, dark, [0, 0.9, 0.34], [0.34, 0.04, 0.34], [1.1, 0, 0]);

  // Big head: calm eyes, short beard, short hair; scallop-shell hood pushed back.
  const hx = 0, hy = 1.53, hz = -0.02;
  const front = head(g, skin, dark, hx, hy, hz, 0.05);
  for (const s of [1, -1]) {
    part(g, BOX, dark, [s * 0.095, hy + 0.1, front + 0.005], [0.1, 0.03, 0.03]);
  }
  part(g, BOX, dark, [0, hy - 0.17, hz + 0.17], [0.36, 0.11, 0.2]);
  part(g, BOX, dark, [0, hy - 0.1, front + 0.005], [0.14, 0.04, 0.03]);
  part(g, BALL, dark, [0, hy + 0.1, hz - 0.08], [0.64, 0.46, 0.6]);
  part(g, CYL, teal, [0, 1.28, -0.1], [0.46, 0.1, 0.42]);
  // Hood: a shell bowl open to the front, sitting behind the head, ribs fanning on its back.
  part(g, DOME, sand, [0, hy + 0.04, hz - 0.2], [1.0, 0.38, 0.96], [-Math.PI / 2, 0, 0]);
  for (const a of [-1.0, -0.5, 0, 0.5, 1.0]) {
    part(g, BOX, coral, [Math.sin(a) * 0.2, hy + 0.04 + Math.cos(a) * 0.24, hz - 0.36], [0.05, 0.46, 0.06], [0, 0, -a]);
  }
  part(g, BOX, coral, [0, hy - 0.38, hz - 0.22], [0.3, 0.1, 0.12]);

  headAnchor(g, hx, hy, front);
  return g;
}

// ---------------- Iron Mantis: clockwork ninja ----------------
function buildIronMantis(c: Character): Group {
  const g = new Group();
  const plum = mat(c.colors.primary);
  const gold = mat(c.colors.secondary);
  const steel = mat('#8f9aa6');
  const skin = mat('#c68c5a');
  const dark = mat('#2a2421');

  wheels(g, dark, steel, 0.22, 0.55, 0.52, 0.48);

  // Low chassis rail and a plum segmented pod with gold bands at the back.
  part(g, BOX, dark, [0, 0.36, 0], [0.4, 0.12, 1.3]);
  part(g, BALL, gold, [0, 0.62, -0.5], [0.66, 0.44, 0.8]);
  for (const z of [-0.3, -0.5, -0.7]) {
    part(g, CYL, plum, [0, 0.62, z], [0.6 - Math.abs(z + 0.5) * 0.6, 0.05, 0.42 - Math.abs(z + 0.5) * 0.5], [Math.PI / 2, 0, 0]);
  }

  // Six spiky legs, three per side, knees high, feet out to the wheels.
  for (const s of [1, -1]) {
    for (const [z, splay] of [[0.3, 0.4], [0, 0], [-0.3, -0.4]] as const) {
      const leg = new Group();
      leg.position.set(s * 0.16, 0.48, z);
      leg.rotation.set(0, s * splay * 0.6, 0);
      g.add(leg);
      part(leg, BOX, dark, [s * 0.22, 0.14, 0], [0.46, 0.08, 0.08], [0, 0, s * 0.55]);
      part(leg, BOX, dark, [s * 0.54, 0.08, 0], [0.08, 0.44, 0.08], [0, 0, s * 0.5]);
      part(leg, CONE4, steel, [s * 0.43, 0.38, 0], [0.1, 0.26, 0.1]);
    }
  }

  // Driver: plum jacket with a gold hem, gold sash across the chest, high collar with gold trim.
  part(g, BOX, plum, [0, 0.98, 0.0], [0.5, 0.5, 0.32]);
  part(g, BOX, gold, [0, 0.75, 0.0], [0.52, 0.05, 0.34]);
  part(g, BOX, gold, [0, 1.0, 0.0], [0.6, 0.1, 0.35], [0, 0, 0.75]);
  part(g, BOX, gold, [-0.22, 0.8, 0.17], [0.12, 0.12, 0.04], [0, 0, 0.75]);
  part(g, BOX, gold, [-0.25, 0.68, 0.17], [0.07, 0.2, 0.03], [0, 0, -0.25]);
  part(g, CYL, plum, [0, 1.26, -0.02], [0.4, 0.1, 0.36]);
  part(g, CYL, gold, [0, 1.32, -0.02], [0.42, 0.03, 0.38]);

  // Big steel clockwork gauntlets raised in a mantis-claw stance.
  for (const s of [1, -1]) {
    part(g, BOX, plum, [s * 0.32, 1.1, 0.08], [0.15, 0.15, 0.36], [0.5, 0, 0]);
    part(g, BOX, steel, [s * 0.36, 1.12, 0.36], [0.22, 0.36, 0.22], [-0.35, 0, 0]);
    part(g, CYL6, gold, [s * 0.36, 1.02, 0.32], [0.25, 0.05, 0.25], [-0.35, 0, 0]);
    part(g, BOX, steel, [s * 0.36, 1.3, 0.5], [0.2, 0.12, 0.2], [0.5, 0, 0]);
    for (const dx of [-0.06, 0.06]) {
      part(g, CONE4, steel, [s * 0.36 + dx, 1.22, 0.62], [0.06, 0.24, 0.06], [2.2, 0, 0]);
    }
  }

  // Big head: steel half-mask visor over the eyes (mantis badge on it); mouth and lower face visible.
  const hx = 0, hy = 1.56, hz = 0.0;
  const front = head(g, skin, dark, hx, hy, hz, 0.08);
  part(g, BOX, dark, [0, hy - 0.11, front + 0.005], [0.1, 0.03, 0.03]);
  part(g, BALL, dark, [0, hy + 0.1, hz - 0.1], [0.66, 0.5, 0.6]);
  part(g, BOX, steel, [0, hy + 0.05, front + 0.02], [0.46, 0.16, 0.07]);
  for (const s of [1, -1]) {
    part(g, BOX, steel, [s * 0.26, hy + 0.05, hz + 0.12], [0.07, 0.14, 0.3], [0, s * 0.35, 0]);
  }
  part(g, BOX, dark, [0, hy + 0.04, front + 0.058], [0.34, 0.03, 0.01]);
  part(g, GEM, gold, [0, hy + 0.15, front + 0.04], [0.1, 0.1, 0.05]);
  part(g, CONE4, steel, [0, hy + 0.15, front + 0.07], [0.11, 0.1, 0.03], [0, 0, Math.PI]);
  // Long braid falls from behind her ear over the shoulder onto the jacket front.
  for (let i = 0; i < 4; i++) {
    part(g, GEM, dark, [-0.27 + i * 0.015, hy - 0.14 - i * 0.14, hz - 0.08 + i * 0.09], [0.13, 0.17, 0.13]);
  }
  part(g, CYL6, gold, [-0.21, hy - 0.7, hz + 0.24], [0.1, 0.06, 0.1]);

  // Wind-up gear pack on her back: a steel housing with a gear that spins (axis along z).
  part(g, BOX, steel, [0.06, 1.0, -0.24], [0.34, 0.38, 0.14]);
  const gear = new Group();
  gear.name = SPINNER;
  gear.position.set(0.06, 1.0, -0.33);
  gear.rotation.set(-Math.PI / 2, 0, 0);
  g.add(gear);
  part(gear, CYL, steel, [0, 0, 0], [0.38, 0.05, 0.38]);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    part(gear, BOX, steel, [Math.cos(a) * 0.21, 0, Math.sin(a) * 0.21], [0.08, 0.05, 0.08], [0, -a, 0]);
  }
  part(gear, CYL6, gold, [0, 0.04, 0], [0.12, 0.06, 0.12]);
  part(gear, BOX, gold, [0, 0.07, 0], [0.3, 0.03, 0.05]);

  headAnchor(g, hx, hy, front);
  return g;
}

const BUILDERS: Record<string, (c: Character) => Group> = {
  emberVale: buildEmberVale,
  tidecaller: buildTidecaller,
  ironMantis: buildIronMantis,
};

/**
 * Merge every mesh under `root` (not descending into `skip`) into one mesh per
 * material. Geometry is baked into `root`'s local space.
 */
function mergeByMaterial(root: Object3D, skip: Object3D | null): Mesh[] {
  root.updateMatrixWorld(true);
  const toLocal = new Matrix4().copy(root.matrixWorld).invert();
  const byMat = new Map<Material, BufferGeometry[]>();
  const visit = (o: Object3D): void => {
    if (o === skip) return;
    if (o instanceof Mesh) {
      let geo = (o.geometry as BufferGeometry).clone();
      if (geo.index) geo = geo.toNonIndexed();
      for (const name of Object.keys(geo.attributes)) {
        if (name !== 'position' && name !== 'normal') geo.deleteAttribute(name);
      }
      geo.applyMatrix4(new Matrix4().multiplyMatrices(toLocal, o.matrixWorld));
      const m = o.material as Material;
      const list = byMat.get(m) ?? [];
      list.push(geo);
      byMat.set(m, list);
    }
    for (const child of o.children) visit(child);
  };
  for (const child of root.children) visit(child);
  const out: Mesh[] = [];
  for (const [m, geos] of byMat) {
    const merged = mergeGeometries(geos, false);
    if (!merged) throw new Error('mergeGeometries failed');
    for (const geo of geos) geo.dispose();
    out.push(new Mesh(merged, m));
  }
  return out;
}

/** Turn a builder's many-part group into a few merged meshes + named anchors. */
function compile(raw: Group): Group {
  const spinnerRaw = raw.getObjectByName(SPINNER) ?? null;
  const out = new Group();
  out.add(...mergeByMaterial(raw, spinnerRaw));
  if (spinnerRaw) {
    const spinner = new Group();
    spinner.name = SPINNER;
    spinner.position.copy(spinnerRaw.position);
    spinner.quaternion.copy(spinnerRaw.quaternion);
    spinner.scale.copy(spinnerRaw.scale);
    spinner.add(...mergeByMaterial(spinnerRaw, null));
    out.add(spinner);
  }
  const head = raw.getObjectByName(HEAD_ANCHOR);
  if (head) {
    const anchor = new Object3D();
    anchor.name = HEAD_ANCHOR;
    anchor.position.copy(head.position);
    out.add(anchor);
  }
  return out;
}

// Merged templates, built once per character; models are clones sharing geometry.
const templates = new Map<string, Group>();

/** Kart + driver built from primitives. Forward = +z, sits on y = 0. */
export function buildRacerModel(c: Character): Group {
  let template = templates.get(c.id);
  if (!template) {
    const builder = BUILDERS[c.id];
    if (!builder) throw new Error(`No model for character ${c.id}`);
    template = compile(builder(c));
    templates.set(c.id, template);
  }
  const g = template.clone();
  g.name = c.id;
  return g;
}

/** Front of the face (head anchor) in the model's local space; faces +z. */
export function getHeadAnchor(model: Object3D): Vector3 {
  const anchor = model.getObjectByName(HEAD_ANCHOR);
  return anchor ? anchor.position.clone() : new Vector3(0, 1.5, 0);
}

/** Child that should spin on the turntable (e.g. a wind-up key), if any. */
export function getSpinner(model: Object3D): Object3D | undefined {
  return model.getObjectByName(SPINNER);
}

export function countTriangles(obj: Object3D): number {
  let n = 0;
  obj.traverse((o) => {
    if (o instanceof Mesh) {
      const geo = o.geometry as BufferGeometry;
      n += (geo.index ? geo.index.count : geo.attributes.position.count) / 3;
    }
  });
  return n;
}

export function countMaterials(obj: Object3D): number {
  const set = new Set<Material>();
  obj.traverse((o) => {
    if (o instanceof Mesh) set.add(o.material as Material);
  });
  return set.size;
}

// ---- Portraits: one shared offscreen renderer ----
let portraitRenderer: WebGLRenderer | null = null;

function getPortraitRenderer(): WebGLRenderer {
  if (!portraitRenderer) {
    portraitRenderer = new WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    portraitRenderer.setPixelRatio(1);
  }
  return portraitRenderer;
}

/**
 * Free the portrait renderer's WebGL context once the portraits are cached (phones allow only a
 * few live contexts). `renderPortrait` creates a new one lazily if it is needed again.
 */
export function disposePortraitRenderer(): void {
  if (!portraitRenderer) return;
  portraitRenderer.dispose();
  portraitRenderer.forceContextLoss();
  portraitRenderer = null;
}

export function addStudioLights(scene: Scene): void {
  scene.add(new HemisphereLight(0xfff4e0, 0x403850, 1.6));
  scene.add(new AmbientLight(0xffffff, 0.35));
  const key = new DirectionalLight(0xffffff, 2.2);
  key.position.set(3, 5, 4);
  scene.add(key);
  const rim = new DirectionalLight(0x9fd8ff, 1.0);
  rim.position.set(-4, 3, -3);
  scene.add(rim);
}

/** Head-and-shoulders portrait on the character's secondary colour. */
export function renderPortrait(c: Character, size: number): HTMLCanvasElement {
  const renderer = getPortraitRenderer();
  renderer.setSize(size, size, false);
  const scene = new Scene();
  scene.background = new Color(c.colors.secondary);
  addStudioLights(scene);
  const model = buildRacerModel(c);
  scene.add(model);
  const head = getHeadAnchor(model);
  // Aim at the centre of the head, a little behind the face point.
  const target = head.clone().add(new Vector3(0, -0.08, -0.22));
  const camera = new PerspectiveCamera(32, 1, 0.1, 50);
  camera.position.copy(target).add(new Vector3(0.9, 0.25, 2.0));
  camera.lookAt(target);
  renderer.render(scene, camera);
  const out = document.createElement('canvas');
  out.width = size;
  out.height = size;
  out.getContext('2d')!.drawImage(renderer.domElement, 0, 0, size, size);
  return out;
}
