import { CircleGeometry, Color, Group, Mesh, MeshLambertMaterial, PerspectiveCamera, Scene, WebGLRenderer } from 'three';
import { CHARACTERS } from '../game/characters';
import { readableOn } from '../ui/color';
import { addStudioLights, buildRacerModel, countTriangles, getSpinner, renderPortrait } from './models';

const SPACING = 3.0;
const stage = document.getElementById('stage')!;
const cards = document.getElementById('cards')!;

const renderer = new WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.domElement.dataset.testid = 'turntable';
stage.appendChild(renderer.domElement);

const scene = new Scene();
scene.background = new Color(0x14141c);
addStudioLights(scene);
const camera = new PerspectiveCamera(30, 1, 0.1, 100);

const plinthGeo = new CircleGeometry(1.15, 24);
const plinthMat = new MeshLambertMaterial({ color: 0x2a2a38 });
const turntables: Group[] = [];

CHARACTERS.forEach((c, i) => {
  const x = (i - (CHARACTERS.length - 1) / 2) * SPACING;
  const plinth = new Mesh(plinthGeo, plinthMat);
  plinth.rotation.x = -Math.PI / 2;
  plinth.position.set(x, 0, 0);
  scene.add(plinth);

  const model = buildRacerModel(c);
  model.position.set(x, 0, 0);
  model.rotation.y = 0.6 + i * 0.4;
  scene.add(model);
  turntables.push(model);

  const card = document.createElement('div');
  card.className = 'card';
  const img = document.createElement('img');
  img.src = renderPortrait(c, 176).toDataURL('image/png');
  img.alt = `${c.name} portrait`;
  img.dataset.testid = `portrait-${c.id}`;
  const text = document.createElement('div');
  const h = document.createElement('h2');
  h.textContent = c.name;
  h.style.color = readableOn(c.colors.primary);
  const quote = document.createElement('p');
  quote.className = 'quote';
  quote.textContent = `"${c.catchphrase}"`;
  const tri = document.createElement('p');
  tri.className = 'tri';
  tri.dataset.testid = `tri-${c.id}`;
  tri.textContent = `triangles: ${countTriangles(model)}`;
  text.append(h, quote, tri);
  card.append(img, text);
  cards.appendChild(card);
});

function resize(): void {
  const w = stage.clientWidth;
  const h = stage.clientHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  // Fit three models (about 2.2 m wide, 2.3 m tall each) in view.
  const halfW = (SPACING * (CHARACTERS.length - 1)) / 2 + 1.25;
  const halfH = 1.25;
  const tanV = Math.tan((camera.fov * Math.PI) / 360);
  const dist = Math.max(halfH / tanV, halfW / (tanV * camera.aspect)) + 1.2;
  camera.position.set(0, 1.0 + dist * 0.18, dist);
  camera.lookAt(0, 0.95, 0);
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

let last = performance.now();
renderer.setAnimationLoop((now) => {
  const dt = Math.min((now - last) / 1000, 0.1);
  last = now;
  for (const m of turntables) {
    m.rotation.y += dt * 0.5;
    const spin = getSpinner(m);
    if (spin) spin.rotation.y += dt * 3;
  }
  renderer.render(scene, camera);
});
