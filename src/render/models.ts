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

// ---------------- Ember Vale: forge-smith ----------------
function buildEmberVale(c: Character): Group {
  const g = new Group();
  const orange = mat(c.colors.primary);
  const charcoal = mat(c.colors.secondary);
  const skin = mat('#c98a5e');
  const leather = mat('#7a4a2a');
  const glow = mat('#ff9a2e', true);
  const hair = mat('#8a2c1c');

  wheels(g, charcoal, glow);

  // Anvil kart: wide orange top on a narrow waist, horn pointing forward.
  part(g, BOX, charcoal, [0, 0.28, -0.05], [0.9, 0.18, 1.2]);
  part(g, BOX, charcoal, [0, 0.43, -0.05], [0.55, 0.16, 0.8]);
  part(g, BOX, orange, [0, 0.62, -0.08], [1.1, 0.24, 1.15]);
  part(g, CONE4, orange, [0, 0.64, 0.74], [0.42, 0.55, 0.3], [Math.PI / 2, Math.PI / 4, 0]);
  part(g, BOX, orange, [0, 0.66, -0.72], [0.5, 0.16, 0.2]);

  // Chimney exhaust with glowing coals at the top.
  part(g, CYL, charcoal, [-0.36, 1.05, -0.58], [0.2, 0.8, 0.2]);
  part(g, CYL, charcoal, [-0.36, 1.48, -0.58], [0.3, 0.1, 0.3]);
  part(g, CYL, glow, [-0.36, 1.54, -0.58], [0.22, 0.04, 0.22]);

  // Driver: torso, leather apron, bare forearms.
  part(g, BOX, charcoal, [0, 1.02, -0.18], [0.5, 0.5, 0.34]);
  part(g, BOX, leather, [0, 0.98, 0.0], [0.44, 0.56, 0.04]);
  part(g, BOX, leather, [0, 1.2, -0.17], [0.52, 0.06, 0.36]);
  for (const s of [1, -1]) {
    part(g, BOX, orange, [s * 0.31, 1.12, -0.12], [0.16, 0.2, 0.2]);
    part(g, BOX, skin, [s * 0.27, 0.98, 0.12], [0.13, 0.12, 0.38], [0.35, 0, 0]);
  }
  part(g, CYL, charcoal, [0, 0.92, 0.32], [0.36, 0.04, 0.36], [1.1, 0, 0]);

  // Big head, auburn hair with bun, goggles on the forehead.
  part(g, BALL, skin, [0, 1.52, -0.14], [0.56, 0.6, 0.54]);
  part(g, BALL, hair, [0, 1.62, -0.2], [0.6, 0.48, 0.56]);
  part(g, BALL, hair, [0, 1.86, -0.36], [0.28, 0.28, 0.28]);
  part(g, BOX, hair, [0, 1.42, -0.38], [0.42, 0.3, 0.12]);
  part(g, CYL, charcoal, [0, 1.62, -0.14], [0.6, 0.07, 0.58]);
  for (const s of [1, -1]) {
    part(g, CYL6, charcoal, [s * 0.13, 1.64, 0.11], [0.2, 0.08, 0.2], [Math.PI / 2 - 0.3, 0, 0]);
    part(g, CYL6, glow, [s * 0.13, 1.645, 0.15], [0.15, 0.02, 0.15], [Math.PI / 2 - 0.3, 0, 0]);
  }

  // Oversized forge hammer slung across her back, glowing face.
  const hammer = new Group();
  hammer.position.set(0.05, 1.25, -0.42);
  hammer.rotation.set(0, 0, -0.55);
  g.add(hammer);
  part(hammer, CYL, leather, [0, 0, 0], [0.09, 1.3, 0.09]);
  part(hammer, BOX, glow, [0, 0.74, 0], [0.56, 0.32, 0.32]);
  part(hammer, BOX, charcoal, [0.31, 0.74, 0], [0.08, 0.38, 0.38]);
  part(hammer, BOX, charcoal, [-0.31, 0.74, 0], [0.08, 0.38, 0.38]);

  headAnchor(g, 0, 1.55, 0.13);
  return g;
}

// ---------------- Tidecaller: sea warrior ----------------
function buildTidecaller(c: Character): Group {
  const g = new Group();
  const green = mat(c.colors.primary);
  const coral = mat(c.colors.secondary);
  const skin = mat('#8a5a3c');
  const pearl = mat('#f2e6cf');
  const dark = mat('#1d3a40');
  const glow = mat('#7ff6ff', true);

  wheels(g, dark, pearl, 0.23);

  // Shell hull: a ribbed half-shell over a pearl keel.
  part(g, BOX, pearl, [0, 0.3, 0], [0.8, 0.12, 1.4]);
  part(g, DOME, green, [0, 0.32, 0], [1.1, 0.9, 1.65]);
  for (const x of [-0.28, 0, 0.28]) {
    part(g, BOX, pearl, [x, 0.64, 0.25], [0.06, 0.06, 0.7], [0.35, 0, 0]);
  }

  // Fins: two swept side fins and a tall dorsal fin at the back.
  for (const s of [1, -1]) {
    part(g, FIN, coral, [s * 0.5, 0.42, -0.2], [s * 0.42, 0.34, 0.05], [0, -s * Math.PI / 2 + s * 0.35, 0]);
  }
  part(g, FIN, coral, [0, 0.6, -0.88], [0.62, 0.78, 0.07], [0, -Math.PI / 2, 0]);

  // Driver: broad torso, huge spiked coral shoulder plates.
  part(g, BOX, green, [0, 1.0, -0.08], [0.52, 0.5, 0.34]);
  part(g, BOX, pearl, [0, 0.88, 0.1], [0.4, 0.08, 0.04]);
  for (const s of [1, -1]) {
    part(g, GEM, coral, [s * 0.42, 1.24, -0.08], [0.56, 0.34, 0.52]);
    part(g, CONE, coral, [s * 0.56, 1.5, 0.02], [0.16, 0.36, 0.16], [0, 0, -s * 0.55]);
    part(g, CONE, coral, [s * 0.46, 1.46, -0.24], [0.14, 0.3, 0.14], [-0.45, 0, -s * 0.35]);
    part(g, BOX, skin, [s * 0.28, 0.95, 0.16], [0.13, 0.12, 0.36], [0.35, 0, 0]);
  }
  part(g, CYL, dark, [0, 0.9, 0.34], [0.34, 0.04, 0.34], [1.1, 0, 0]);

  // Big head with a tall spiral conch helmet sweeping backwards.
  part(g, BALL, skin, [0, 1.5, -0.04], [0.5, 0.54, 0.48]);
  part(g, BOX, glow, [0, 1.52, 0.2], [0.34, 0.06, 0.04]);
  part(g, DOME, pearl, [0, 1.58, -0.06], [0.58, 0.5, 0.56]);
  const conch = new Group();
  conch.position.set(0, 1.78, -0.14);
  conch.rotation.set(-1.15, 0, 0);
  g.add(conch);
  part(conch, CONE, pearl, [0, 0.24, 0], [0.54, 0.5, 0.54]);
  part(conch, CYL6, coral, [0, 0.12, 0], [0.42, 0.06, 0.42], [0.1, 0, 0.12]);
  part(conch, CYL6, coral, [0, 0.32, 0], [0.3, 0.05, 0.3], [0.1, 0, -0.12]);
  part(conch, CONE, coral, [0, 0.54, 0], [0.12, 0.16, 0.12]);

  headAnchor(g, 0, 1.55, 0.2);
  return g;
}

// ---------------- Iron Mantis: clockwork insect ----------------
function buildIronMantis(c: Character): Group {
  const g = new Group();
  const brass = mat(c.colors.primary);
  const olive = mat(c.colors.secondary);
  const iron = mat('#33302b');
  const eye = mat('#9cff3a', true);
  const copper = mat('#c4683a');

  wheels(g, iron, copper, 0.22, 0.55, 0.52, 0.48);

  // Low chassis rail and segmented abdomen at the back.
  part(g, BOX, iron, [0, 0.36, 0], [0.4, 0.12, 1.3]);
  part(g, BALL, olive, [0, 0.66, -0.42], [0.66, 0.5, 0.95]);
  for (const z of [-0.2, -0.45, -0.7]) {
    part(g, CYL, brass, [0, 0.66, z], [0.6 - Math.abs(z + 0.45) * 0.5, 0.05, 0.48 - Math.abs(z + 0.45) * 0.4], [Math.PI / 2, 0, 0]);
  }

  // Six spiky legs, three per side, knees high, feet out to the wheels.
  for (const s of [1, -1]) {
    for (const [z, splay] of [[0.3, 0.4], [0, 0], [-0.3, -0.4]] as const) {
      const leg = new Group();
      leg.position.set(s * 0.16, 0.48, z);
      leg.rotation.set(0, s * splay * 0.6, 0);
      g.add(leg);
      part(leg, BOX, olive, [s * 0.22, 0.14, 0], [0.46, 0.08, 0.08], [0, 0, s * 0.55]);
      part(leg, BOX, olive, [s * 0.54, 0.08, 0], [0.08, 0.44, 0.08], [0, 0, s * 0.5]);
      part(leg, CONE4, brass, [s * 0.43, 0.38, 0], [0.1, 0.26, 0.1]);
    }
  }

  // Upright thorax rising forward, triangular head with big glowing eyes.
  part(g, BOX, brass, [0, 0.82, 0.18], [0.34, 0.62, 0.3], [0.45, 0, 0]);
  part(g, BOX, olive, [0, 1.14, 0.32], [0.24, 0.24, 0.22], [0.45, 0, 0]);
  part(g, CONE, brass, [0, 1.38, 0.42], [0.66, 0.42, 0.36], [Math.PI, 0, 0]);
  for (const s of [1, -1]) {
    part(g, BALL, eye, [s * 0.27, 1.46, 0.44], [0.22, 0.26, 0.22]);
    // Antennae sweeping up and back.
    part(g, CYL6, iron, [s * 0.12, 1.86, 0.3], [0.03, 0.62, 0.03], [-0.35, 0, -s * 0.35]);
    part(g, GEM, copper, [s * 0.23, 2.16, 0.2], [0.07, 0.07, 0.07]);
  }

  // Folded mantis arms: upper arm forward, spiked forearm folded back up.
  for (const s of [1, -1]) {
    part(g, BOX, olive, [s * 0.24, 1.0, 0.5], [0.13, 0.13, 0.5], [0.6, 0, 0]);
    part(g, BOX, brass, [s * 0.24, 1.02, 0.66], [0.12, 0.5, 0.12], [-0.3, 0, 0]);
    for (const y of [0.88, 1.02, 1.16]) {
      part(g, CONE4, iron, [s * 0.24, y, 0.76 - (y - 0.88) * 0.3], [0.06, 0.18, 0.06], [Math.PI / 2, 0, 0]);
    }
  }

  // Clockwork wind-up key on the abdomen (spins on the turntable).
  const key = new Group();
  key.name = SPINNER;
  key.position.set(0, 1.1, -0.5);
  g.add(key);
  part(key, CYL6, copper, [0, -0.06, 0], [0.07, 0.16, 0.07]);
  part(key, CYL6, copper, [0, 0.1, 0], [0.12, 0.08, 0.12]);
  part(key, BOX, copper, [0.17, 0.14, 0], [0.2, 0.2, 0.04], [0, 0, Math.PI / 4]);
  part(key, BOX, copper, [-0.17, 0.14, 0], [0.2, 0.2, 0.04], [0, 0, Math.PI / 4]);

  headAnchor(g, 0, 1.34, 0.6);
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
