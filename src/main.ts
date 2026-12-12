import { WebGLRenderer } from 'three';
import { makeAI } from './game/ai';
import { CHARACTERS } from './game/characters';
import { makeLoop } from './game/loop';
import { loadBest, safeStorage, saveBestIfFaster, share, shareText } from './game/share';
import { newRace, positions, stepRace, type Controller, type RaceState } from './game/race';
import { buildTrack } from './game/track';
import { lavaTemple } from './game/tracks/lavaTemple';
import type { InputState } from './game/types';
import { disposePortraitRenderer, renderPortrait } from './render/models';
import { RaceScene } from './render/scene';
import { DebugOverlay, debugEnabled } from './ui/debug';
import { installGestureGuards } from './ui/gestures';
import { Hud, type ResultRow } from './ui/hud';
import { Controls, type ControlLayout } from './ui/touch';
import { NO_DATA_MS, TiltInput, requestTiltPermission, tiltSupported } from './ui/tilt';

const INTRO = 1.0; // s of "ROUND 1 — RACE!" before the 3-2-1 countdown
const GO_SHOW = 0.8; // s "GO!" stays up
const RESULTS_DELAY = 3; // s after the player finishes
const PHRASE_UNTIL = 2.2; // s into intro+countdown the catchphrase shows
const AI_SKILL = 0.7;
/** `?hq` keeps the full pixel ratio (no automatic quality drop). */
const PIN_QUALITY = new URLSearchParams(location.search).has('hq');
/** `?autopilot` lets the AI drive the player's kart (demos, headless perf runs). */
const DEBUG = debugEnabled();
const AUTOPILOT = DEBUG && new URLSearchParams(location.search).has('autopilot');
const QUALITY_WARMUP = 1; // s ignored before measuring fps
const IDLE: InputState = { steer: 0, brake: false, drift: false, special: false };
const RELOAD_AFTER = 3000; // ms without a WebGL context restore before offering a reload

installGestureGuards();

const track = buildTrack(lavaTemple);
const gameEl = document.getElementById('game')!;
const uiEl = document.getElementById('ui')!;
const padEl = document.getElementById('pad')!;
const probe = document.getElementById('safe-probe')!;

const renderer = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
let pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
renderer.setPixelRatio(pixelRatio);
gameEl.appendChild(renderer.domElement);

const world = new RaceScene(track);
const hud = new Hud(uiEl);
const debug = DEBUG ? new DebugOverlay(uiEl) : null;

type Mode = 'title' | 'select' | 'race' | 'results';
let mode: Mode = 'title';
let race: RaceState | null = null;
let playerChar = CHARACTERS[0].id;
let controls: Controls | null = null;
let ais = new Map<string, Controller>();
let autopilot: Controller | null = null;
let intro = 0;
let finishedFor = 0;
let prevSpecial = false;
let portraits: Map<string, string> | null = null;

// ---------- layout / pause ----------

function safeInsets(): { left: number; right: number; bottom: number } {
  const cs = getComputedStyle(probe);
  return { left: parseFloat(cs.paddingLeft) || 0, right: parseFloat(cs.paddingRight) || 0, bottom: parseFloat(cs.paddingBottom) || 0 };
}

function layout(): ControlLayout {
  const s = safeInsets();
  return { width: window.innerWidth, height: window.innerHeight, safeLeft: s.left, safeRight: s.right, safeBottom: s.bottom };
}

const isPortrait = (): boolean => window.innerHeight > window.innerWidth;
let paused = false;

// ---------- tilt steering ----------

const settings = safeStorage();
const TILT_KEY = 'shiny-waffle.tilt';
const tilt = new TiltInput();
let tiltOn = tiltSupported() && settings.get(TILT_KEY) === '1';
let playerSteer = 0; // the steering the player kart got on the last step (debug hook)

/** Switch tilt on or off from a tap on the select screen. */
function setTilt(want: boolean): Promise<{ on: boolean; message?: string }> {
  if (!want) {
    tiltOn = false;
    settings.set(TILT_KEY, '0');
    tilt.stop();
    return Promise.resolve({ on: false });
  }
  // First statement in the tap: iOS shows its permission prompt only from a tap.
  return requestTiltPermission().then((ok) => {
    if (!ok) return { on: false, message: 'Tilt was not allowed. Close and reopen Safari to be asked again.' };
    tilt.start();
    return new Promise((done) => {
      const t0 = performance.now();
      const wait = () => {
        if (tilt.roll !== null) {
          tiltOn = true;
          settings.set(TILT_KEY, '1');
          tilt.stop(); // listens again when the race starts
          done({ on: true });
        } else if (performance.now() - t0 > NO_DATA_MS) {
          tilt.stop();
          done({ on: false, message: 'No tilt sensor found on this device.' });
        } else setTimeout(wait, 50);
      };
      wait();
    });
  });
}

function relayout(): void {
  const l = layout();
  hud.layoutButtons(l);
  controls?.layout(l);
}

function resize(): void {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h);
  renderer.domElement.dataset.pixelRatio = String(pixelRatio);
  world.resize(w, h);
  relayout();
  hud.setRotate(isPortrait());
}
function onResize(): void {
  resize();
  // env(safe-area-inset-*) can still be stale right after a rotation: lay out again next frame.
  requestAnimationFrame(relayout);
}
window.addEventListener('resize', onResize);
window.addEventListener('orientationchange', onResize);
resize();

// ---------- suspend (tap to resume / pause menu / lost graphics) ----------

/** Why the race is held still: null = running. While suspended nothing moves and input is ignored. */
type Suspend = null | 'tap' | 'menu' | 'restoring' | 'reload';
let suspended: Suspend = null;
let contextLost = false;
let reloadTimer = 0;

const raceLive = (): boolean => mode === 'race' && race !== null && race.phase !== 'finished';

function suspend(kind: Exclude<Suspend, null>): void {
  controls?.releaseAll();
  suspended = kind;
  if (kind === 'menu') hud.showOverlay('menu', { onResume: resume, onQuit: showTitle });
  else if (kind === 'tap') hud.showOverlay('tap', { onResume: resume });
  else if (kind === 'restoring') hud.showOverlay('restoring');
  else hud.showOverlay('reload', { onReload: () => location.reload() });
}

function resume(): void {
  if (contextLost) return;
  suspended = null;
  hud.hideOverlay();
  controls?.releaseAll();
  tilt.calibrate(); // after a pause the phone is held differently: that is straight now
  loop.reset(); // no catch-up burst
  lastNow = performance.now();
  qualityAcc = -QUALITY_WARMUP;
  qualityFrames = 0;
}

/** Coming back from a hidden tab, the lock screen or portrait: wait for a tap before racing on. */
function holdForTap(): void {
  if (raceLive() && suspended === null) suspend('tap');
}

hud.onPause = () => {
  if (raceLive() && suspended === null) suspend('menu');
};

const canvas = renderer.domElement;
canvas.addEventListener('webglcontextlost', (e) => {
  e.preventDefault(); // allow the browser to restore the context
  contextLost = true;
  suspend('restoring');
  clearTimeout(reloadTimer);
  reloadTimer = window.setTimeout(() => {
    if (contextLost) suspend('reload');
  }, RELOAD_AFTER);
});
canvas.addEventListener('webglcontextrestored', () => {
  contextLost = false;
  clearTimeout(reloadTimer);
  if (raceLive()) suspend('tap');
  else {
    suspended = null;
    hud.hideOverlay();
  }
});

// ---------- simulation ----------

function step(dt: number): void {
  if (mode !== 'race' || !race) return;
  if (intro > 0) {
    if (tiltOn) tilt.calibrate();
    intro = Math.max(0, intro - dt);
    return;
  }
  const inputs = new Map<string, InputState>();
  for (const r of race.racers) {
    if (r.isPlayer) {
      if ((r.finishTime !== undefined || AUTOPILOT) && autopilot) {
        inputs.set(r.id, autopilot(r, race, track));
        continue;
      }
      const s = controls?.state ?? IDLE;
      // Special is edge-triggered: fires only on the step the button goes down.
      const special = s.special && !prevSpecial;
      prevSpecial = s.special;
      let steer = s.steer;
      if (tiltOn) {
        // Until GO! the way the phone is held becomes straight ahead. ◀ ▶ win over tilt.
        if (race.phase === 'countdown') tilt.calibrate();
        const t = tilt.update(dt);
        if (!controls?.steerHeld) steer = t;
      }
      playerSteer = steer;
      inputs.set(r.id, { steer, brake: s.brake, drift: s.drift, special });
    } else {
      const ai = ais.get(r.id);
      inputs.set(r.id, ai && race.phase !== 'countdown' ? ai(r, race, track) : IDLE);
    }
  }
  race = stepRace(race, track, CHARACTERS, inputs, dt);
  world.afterStep(race, dt);
  if (race.phase === 'finished') {
    finishedFor += dt;
    if (finishedFor >= RESULTS_DELAY) showResults();
  }
}

function banner(r: RaceState): string | null {
  if (intro > 0) return 'ROUND 1 — RACE!';
  if (r.phase === 'countdown') return String(Math.max(1, Math.ceil(r.countdown - 1e-9)));
  if (r.phase === 'racing' && r.time < GO_SHOW) return 'GO!';
  if (r.phase === 'finished') return 'FINISH!';
  return null;
}

// ---------- render ----------

let lastNow = performance.now();
let frameDt = 0;
let qualityAcc = 0;
let qualityFrames = 0;
let qualityDropped = false;

function render(alpha = 1): void {
  if (mode === 'race' && race) {
    const player = race.racers.find((r) => r.isPlayer)!;
    world.update(race, frameDt, player.id, alpha);
    const order = positions(race, track);
    const elapsed = INTRO + 3 - intro - race.countdown + (race.phase === 'countdown' ? 0 : race.time);
    hud.update({
      lap: player.lap + 1,
      laps: race.laps,
      position: order.indexOf(player.id) + 1,
      time: race.phase === 'countdown' ? 0 : player.finishTime ?? race.time,
      banner: banner(race),
      catchphrase: race.phase === 'countdown' && elapsed < PHRASE_UNTIL ? CHARACTERS.find((c) => c.id === playerChar)!.catchphrase : null,
      input: controls?.state ?? IDLE,
      meter: player.special.meter,
      specialActive: player.special.active > 0,
    });
  } else {
    world.orbit(frameDt);
  }
  renderer.render(world.scene, world.camera);
  debug?.frame(frameDt * 1000, { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, pixelRatio });
}

/** Drop to pixel ratio 1 once if the race averages under 45 fps over 2 s. */
function autoQuality(): void {
  if (qualityDropped || PIN_QUALITY || mode !== 'race' || pixelRatio <= 1) return;
  qualityAcc += frameDt;
  if (qualityAcc <= 0) return; // warm-up (shader compiles, resume)
  qualityFrames++;
  if (qualityAcc < 2) return;
  const fps = qualityFrames / qualityAcc;
  qualityAcc = 0;
  qualityFrames = 0;
  if (fps < 45) {
    qualityDropped = true;
    pixelRatio = 1;
    renderer.setPixelRatio(1);
    resize();
  }
}

const loop = makeLoop(step, render);

renderer.setAnimationLoop((now: number) => {
  const shouldPause = document.hidden || isPortrait();
  if (shouldPause) {
    paused = true;
    holdForTap();
    lastNow = now;
    return;
  }
  if (paused) {
    paused = false;
    loop.reset(); // no catch-up burst after a pause
    qualityAcc = -QUALITY_WARMUP;
    qualityFrames = 0;
  }
  if (suspended !== null) {
    // Held still: draw the frozen race (no time passes, no steps). alpha 0 matches the first
    // frame after resume (loop.reset), so the karts do not hop when the race continues.
    lastNow = now;
    frameDt = 0;
    if (!contextLost) render(0);
    return;
  }
  frameDt = Math.min(0.1, Math.max(0, (now - lastNow) / 1000));
  lastNow = now;
  autoQuality();
  loop.frame(now);
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    paused = true;
    holdForTap();
  }
});

// ---------- screens ----------

function showTitle(): void {
  endRace();
  mode = 'title';
  hud.showTitle(showSelect);
}

function showSelect(): void {
  mode = 'select';
  if (!portraits) {
    portraits = new Map(CHARACTERS.map((c) => [c.id, renderPortrait(c, 192).toDataURL('image/png')]));
    disposePortraitRenderer(); // cached as data URLs: free the second WebGL context
  }
  hud.showSelect(CHARACTERS, portraits, startRace, tiltSupported() ? { on: tiltOn, onChange: setTilt } : undefined);
}

function startRace(charId: string): void {
  endRace();
  playerChar = charId;
  race = newRace(track, CHARACTERS, charId);
  ais = new Map();
  let n = 0;
  for (const r of race.racers) if (!r.isPlayer) ais.set(r.id, makeAI(++n, AI_SKILL));
  autopilot = makeAI(99, 0.8);
  world.setRacers(race, CHARACTERS);
  padEl.hidden = false;
  controls = new Controls(padEl);
  controls.layout(layout());
  if (tiltOn) {
    // Start runs from a tap. After a reload iOS must be asked again; when allowed earlier in this
    // visit it answers at once with no prompt.
    requestTiltPermission().then((ok) => {
      if (!ok) tilt.stop();
    });
    tilt.start();
  }
  intro = INTRO;
  finishedFor = 0;
  qualityAcc = -QUALITY_WARMUP;
  qualityFrames = 0;
  prevSpecial = false;
  mode = 'race';
  hud.showRace();
  loop.reset();
}

function endRace(): void {
  if (!contextLost) {
    suspended = null;
    hud.hideOverlay();
  }
  controls?.dispose();
  controls = null;
  tilt.stop();
  padEl.hidden = true;
  world.clearRacers();
  race = null;
}

function showResults(): void {
  if (!race) return;
  const r = race;
  const order = positions(r, track);
  const byId = new Map(r.racers.map((x) => [x.id, x]));
  const finished = r.racers.filter((x) => x.finishTime !== undefined).sort((a, b) => a.finishTime! - b.finishTime!);
  const rest = order.map((id) => byId.get(id)!).filter((x) => x.finishTime === undefined);
  const rows: ResultRow[] = [...finished, ...rest].map((x) => ({
    name: x.name,
    color: CHARACTERS.find((c) => c.id === x.characterId)!.colors.primary,
    time: x.finishTime ?? null,
    isPlayer: x.isPlayer,
  }));
  const player = r.racers.find((x) => x.isPlayer)!;
  const bestLap = player.lapTimes.length ? Math.min(...player.lapTimes) : null;
  const char = playerChar;
  endRace();
  mode = 'results';
  const opts: Parameters<Hud['showResults']>[0] = { rows, bestLap, onRetry: () => startRace(char), onMenu: showTitle };
  if (bestLap !== null) {
    const store = safeStorage();
    opts.newBest = saveBestIfFaster(store, lavaTemple.name, bestLap);
    opts.bestEver = loadBest(store, lavaTemple.name);
    const text = shareText(lavaTemple.name, bestLap);
    opts.shareText = text;
    opts.onShare = () => share(text);
  }
  hud.showResults(opts);
}

showTitle();

// Debug-only test hooks (absent without ?debug).
if (DEBUG) {
  const w = window as unknown as { __game: () => unknown; __finishPlayer: () => void };
  w.__game = () => ({ mode, phase: race?.phase ?? null, time: race?.time ?? 0, paused, suspended, pixelRatio, input: { ...(controls?.state ?? IDLE) }, tiltOn, playerSteer });
  /** Marks the player as finished now (one lap at the current time), so results come up in 3 s. */
  w.__finishPlayer = () => {
    if (!race || race.phase !== 'racing') return;
    const t = race.time;
    race = {
      ...race,
      phase: 'finished',
      racers: race.racers.map((x) => (x.isPlayer ? { ...x, lap: race!.laps, lapTimes: [t], finishTime: t } : x)),
    };
  };
}
