# Shiny-waffle First Slice Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the cloud environment, the GitHub Pages deploy, and the first playable slice: one full 3-lap race on Lava Temple with 3 original characters and touch controls on a phone browser.

**Architecture:** Game logic (track, kart physics, race rules, AI, specials) is pure TypeScript with no Three.js imports, so it is unit-tested with Vitest. A thin rendering/UI layer (Three.js scene, DOM HUD, touch controls) reads game state each frame. A fixed-step simulation (60 Hz) runs inside a `requestAnimationFrame` loop.

**Tech Stack:** TypeScript 7, Vite 8, Three.js 0.187, Vitest 5, Playwright (pre-installed in the cloud image — do not install another version), GitHub Actions + GitHub Pages.

**Spec:** `docs/superpowers/specs/2026-12-11-shiny-waffle-kart-design.md`

**Scope:** This plan covers delivery steps 1–2 of spec §8.10 plus hosting (§8.11) and test points 1–2 (§8.12). A second plan covers the other 3 characters, Tidal Docks, Time Trial, settings and difficulty levels.

## Global Constraints

- Original IP only (spec §4): no resemblance to Mortal Kombat characters or Mario Kart characters, tracks, items, UI or music. No item boxes.
- Targets: iPhone Safari and Android Chrome, landscape. Portrait shows a "rotate your phone" screen.
- 60 fps target on iPhone 12 class; never below 30 fps.
- Total download ideally under 5 MB; first playable screen under ~5 s on 4G.
- No server, no secrets, no external APIs, no third-party assets.
- Vite `base` is `/shiny-waffle/`. Public URL: `https://christopherparker4931.github.io/shiny-waffle/`.
- 6 racers per race (player + 5 AI), 3 laps. In this slice the 3 characters fill 6 slots (each used twice, AI copies get a "II" suffix). The full cast replaces this in plan 2.
- Auto-accelerate; brake button; drift button; special button. Touch targets at least 44 CSS px.
- Game-logic modules under `src/game/` must not import `three`.
- Debug overlay appears only with `?debug` in the URL.
- Commits end with the session attribution lines; work on branch `claude/first-slice`.

## Review Focus

1. **Tab hidden or phone locked mid-race** → on return the karts must not jump; frame `dt` is clamped to 0.1 s and the fixed-step loop runs at most 5 steps per frame. Test in Task 9.
2. **Finger slides off a touch button, or two fingers lift in any order** → each pointer is tracked by `pointerId`; the button releases when its own pointer ends or leaves. Test in Task 6.
3. **Driving backwards over the finish line or cutting across the infield** → no lap is counted unless all checkpoints were passed in order. Test in Task 5.
4. **Phone rotated or resized during a race** → renderer and camera resize; the race pauses in portrait and resumes in landscape. Test in Task 9 (Playwright).
5. **localStorage blocked (private browsing) or Web Share missing** → no crash; best lap simply is not saved; Share falls back to copy, then to showing the text. Test in Task 10.

---

## File Structure

```
index.html                      app shell, HUD/overlay containers, viewport meta (viewport-fit=cover)
vite.config.ts                  base '/shiny-waffle/', vitest config
package.json / tsconfig.json
.github/workflows/deploy.yml    build + deploy to Pages on push to main
playwright.config.ts            iPhone 13 landscape + Pixel 7 landscape projects
src/main.ts                     boot: create Game, attach to DOM
src/game/types.ts               shared types (Vec2, KartState, InputState, Stats, ...)
src/game/track.ts               spline track: sample, progress, surface query
src/game/tracks/lavaTemple.ts   Lava Temple track data
src/game/kart.ts                kart physics step
src/game/race.ts                countdown, laps, checkpoints, positions, finish
src/game/specials.ts            drift meter + 3 special moves
src/game/ai.ts                  AI driver -> InputState
src/game/characters.ts          character data (3 in this slice)
src/game/loop.ts                fixed-step accumulator
src/game/share.ts               best-lap storage + share text
src/render/scene.ts             Three.js scene, lights, track mesh, chase camera
src/render/models.ts            low-poly character + kart builders
src/render/lookdev.ts           look-development page entry (lookdev.html)
src/ui/touch.ts                 touch/keyboard controls -> InputState
src/ui/hud.ts                   lap, position, timer, countdown, results, rotate screen
src/ui/debug.ts                 fps / frame time / draw calls overlay
lookdev.html                    look-dev page
tests/unit/*.test.ts            Vitest
tests/e2e/*.spec.ts             Playwright
```

---

### Task 1: Project scaffold

**Files:**
- Create: `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `src/main.ts`, `src/game/types.ts`, `playwright.config.ts`, `tests/unit/smoke.test.ts`, `tests/e2e/boot.spec.ts`, `.gitignore`

**Interfaces:**
- Produces: npm scripts `dev`, `build`, `preview`, `test` (vitest run), `e2e` (playwright test); `src/game/types.ts` with:
  ```ts
  export interface Vec2 { x: number; z: number }
  export interface InputState { steer: number /* -1..1 */; brake: boolean; drift: boolean; special: boolean }
  export interface Stats { speed: number; accel: number; grip: number; weight: number } // each 1..5
  ```

- [ ] **Step 1:** `git checkout -b claude/first-slice main` then `git merge --ff-only claude/kart-design` (brings the spec).
- [ ] **Step 2:** `npm init -y`; install `three` and dev deps `typescript vite vitest @types/three @playwright/test`. Pin `@playwright/test` to the version of the pre-installed Playwright (`node -e "console.log(require('playwright/package.json').version)"`).
- [ ] **Step 3: Write tests.** `smoke.test.ts`: `expect(1 + 1).toBe(2)` placeholder replaced in later tasks. `boot.spec.ts`: page at `/shiny-waffle/` has a `<canvas>` and no console errors.
- [ ] **Step 4:** Implement `src/main.ts` to create a Three.js renderer with a coloured background filling the window. `index.html` viewport meta: `width=device-width, initial-scale=1, viewport-fit=cover, user-scalable=no`.
- [ ] **Step 5: Verify.** `npm test` PASS; `npm run build && npx playwright test --trace off` PASS (Playwright `webServer` runs `npm run preview`).
- [ ] **Step 6:** Commit `chore: scaffold Vite + TypeScript + Three.js project`.

### Task 2: Cloud environment

**Files:** none in the repo.

- [ ] **Step 1:** From the folder above the repo, run `if [ -d shiny-waffle ]; then (cd shiny-waffle && npm ci); fi` and see it succeed.
- [ ] **Step 2:** Call `get_environment`, then tell the owner in one sentence what will be created, then call `create_environment`: name `shiny-waffle`, scope `personal`, `allowed_hosts` empty, `allow_package_managers: true`, `allow_mcp_servers: true`, repositories `["christopherparker4931/shiny-waffle"]`, no variables, setup script = the Step 1 line, `switch_session: "network_only"`. The owner approves in the prompt; if they decline, continue in the current environment.
- [ ] **Step 3:** After the switch, re-run `npm ci` to confirm the registry is reachable.

### Task 3: GitHub Pages deploy

**Files:**
- Create: `.github/workflows/deploy.yml`

- [ ] **Step 1:** Workflow: on push to `main` and `workflow_dispatch`; jobs: checkout, setup-node 22, `npm ci`, `npm test`, `npm run build`, `actions/upload-pages-artifact` (path `dist`), `actions/deploy-pages`. Permissions `pages: write`, `id-token: write`, `contents: read`.
- [ ] **Step 2:** Commit `ci: deploy to GitHub Pages`; push. If the push is refused for the workflow file, stop and give the owner the exact file to add in the GitHub web editor.
- [ ] **Step 3:** Enable Pages with `gh api -X POST repos/christopherparker4931/shiny-waffle/pages -f build_type=workflow`. If refused, the owner sets Settings → Pages → Source: GitHub Actions.
- [ ] **Step 4: Verify** after the first merge to `main`: `curl -sI https://christopherparker4931.github.io/shiny-waffle/` returns 200.

### Task 4: Track

**Files:**
- Create: `src/game/track.ts`, `src/game/tracks/lavaTemple.ts`, `tests/unit/track.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export type Surface = 'road' | 'offroad' | 'wall';
  export interface TrackDef { name: string; points: Vec2[] /* closed loop, centre line */; width: number; offroadWidth: number; checkpoints: number /* evenly spaced, >= 8 */; startIndex: number }
  export interface Track { def: TrackDef; length: number;
    sample(s: number): { pos: Vec2; tangent: Vec2 };       // s in metres, wraps
    project(p: Vec2): { s: number; lateral: number };      // nearest centre-line distance + signed offset
    surfaceAt(p: Vec2): Surface;                            // |lateral|<=width/2 road; <=width/2+offroadWidth offroad; else wall
    checkpointAt(s: number): number; }
  export function buildTrack(def: TrackDef): Track;          // Catmull-Rom closed spline, ~1 m arc-length table
  export const lavaTemple: TrackDef;                         // in tracks/lavaTemple.ts, ~900 m, width 14, offroadWidth 6, 12 checkpoints
  ```

- [ ] **Step 1: Write failing tests:** `buildTrack(lavaTemple).length` is between 800 and 1000; `project(sample(s).pos).s ≈ s` (±1 m) for 20 values of s; `surfaceAt` returns `road` at the centre, `offroad` at lateral 9, `wall` at lateral 14; `sample(length + 5).pos ≈ sample(5).pos`; `checkpointAt(0) === 0` and `checkpointAt(length - 1) === 11`.
- [ ] **Step 2:** Run `npx vitest run tests/unit/track.test.ts` → FAIL.
- [ ] **Step 3:** Implement. Lava Temple shape: wide sweeping turns, one hairpin, one long straight with a jump marker (the jump is visual in this slice).
- [ ] **Step 4:** Run → PASS. Commit `feat: spline track and Lava Temple`.

### Task 5: Kart physics and race rules

**Files:**
- Create: `src/game/kart.ts`, `src/game/race.ts`, `src/game/characters.ts`, `tests/unit/kart.test.ts`, `tests/unit/race.test.ts`, `tests/unit/characters.test.ts`

**Interfaces:**
- Produces:
  ```ts
  // kart.ts
  export interface KartState { pos: Vec2; heading: number; speed: number; drifting: boolean; driftDir: -1|0|1; driftCharge: number /* seconds */; boostTime: number; immuneTime: number }
  export function newKart(pos: Vec2, heading: number): KartState;
  export function stepKart(k: KartState, input: InputState, stats: Stats, track: Track, dt: number): KartState; // pure
  export const KART = { baseMaxSpeed: 28, boostMultiplier: 1.35, offroadMultiplier: 0.5, driftLevels: [0.6, 1.2, 2.0] /* s of charge */, boostTimes: [0.5, 0.9, 1.4] };
  // characters.ts
  export interface Character { id: string; name: string; catchphrase: string; colors: { primary: string; secondary: string }; stats: Stats; special: 'sparkTrail'|'waveSurge'|'ram' }
  export const CHARACTERS: Character[]; // emberVale, tidecaller, ironMantis
  // race.ts
  export type Phase = 'countdown' | 'racing' | 'finished';
  export interface Racer { id: string; characterId: string; isPlayer: boolean; kart: KartState; lap: number; nextCheckpoint: number; lapTimes: number[]; finishTime?: number }
  export interface RaceState { phase: Phase; time: number /* since GO */; countdown: number /* 3..0 */; racers: Racer[]; laps: 3 }
  export function newRace(track: Track, chars: Character[], playerCharId: string): RaceState; // 6 racers on a 2-wide grid
  export function updateRaceProgress(r: RaceState, track: Track, dt: number): RaceState;     // countdown, checkpoints, laps, finish
  export function positions(r: RaceState, track: Track): string[];                          // racer ids, 1st..6th
  ```
- Stats map: max speed = `baseMaxSpeed * (0.85 + 0.06*speed)`, accel and grip scale the same way; weight affects bumps (Task 7).
- Characters (spec §8.4): Ember Vale balanced (3,3,3,3), forge-smith, orange/charcoal, catchphrase "Hammer down!"; Tidecaller high grip (3,3,5,2), sea-green/coral, "Ride the tide."; Iron Mantis heavy (3,2,3,5), brass/olive, "Gears never tire."

- [ ] **Step 1: Write failing kart tests:** from rest with `steer:0` the kart reaches ≥95% of max speed within 6 s and never exceeds it; `steer:1` turns heading in the positive direction; on `offroad` the speed settles at ≤ `offroadMultiplier` × max; reaching `wall` pushes the kart back to `road/offroad` and drops speed by ≥40% (no hard stop to 0); holding drift while steering 1.3 s then releasing gives `boostTime === 0.9` and speed above max while `boostTime > 0`; drift released at 0.3 s gives no boost; `stepKart` does not mutate its input.
- [ ] **Step 2: Write failing race tests:** countdown goes 3→0 in 3 s and only then `phase === 'racing'`; a racer passing checkpoints 0..11 in order and crossing start completes lap 1 with a recorded lap time; **driving backwards across the start line, or jumping from checkpoint 2 to 11, does not count a lap (Review Focus 3)**; after 3 laps the racer has `finishTime`; `phase` becomes `finished` when the player finishes; `positions` ranks by lap, then checkpoint, then distance to next checkpoint.
- [ ] **Step 3: Write failing character tests:** 3 characters; unique ids and unique primary colours; every stat in 1..5; every catchphrase non-empty and ≤ 30 chars.
- [ ] **Step 4:** Run → FAIL. Implement. Run → PASS.
- [ ] **Step 5:** Commit `feat: arcade kart physics, race rules and first three characters`.

### Task 6: Touch and keyboard controls

**Files:**
- Create: `src/ui/touch.ts`, `tests/unit/touch.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export interface ControlLayout { width: number; height: number; safeLeft: number; safeRight: number; safeBottom: number }
  export type Zone = 'left' | 'right' | 'brake' | 'drift' | 'special' | null;
  export function zoneAt(x: number, y: number, l: ControlLayout): Zone;
  export class Controls { constructor(el: HTMLElement); readonly state: InputState; pointerDown(id: number, x: number, y: number): void; pointerMove(id: number, x: number, y: number): void; pointerUp(id: number): void; layout(l: ControlLayout): void; dispose(): void }
  ```
- Layout: bottom-left two steering zones (each ≥ 88×88 px), bottom-right drift (large) and special (smaller, above), brake at bottom-right edge. Inset by safe areas (`env(safe-area-inset-*)`). Buttons 40% opaque; nothing in the top 60% of the screen.
- Keyboard (testing only): arrows/A-D steer, Space drift, Shift special, S/Down brake.

- [ ] **Step 1: Write failing tests:** `zoneAt` returns the expected zone for the centre of each button at 844×390 with safe-area 47 px left/right; returns `null` in the top half; **pointer 1 holds `left`, pointer 2 holds `drift`, pointer 1 lifts → `steer === 0` and `drift === true`; a pointer that moves from `left` to `null` releases `left` (Review Focus 2)**; `pointerUp` for an unknown id does nothing.
- [ ] **Step 2:** Run → FAIL. Implement (Pointer Events, `touch-action: none`, `preventDefault` to stop page scroll and double-tap zoom). Run → PASS.
- [ ] **Step 3:** Commit `feat: multi-touch controls with safe-area layout`.

### Task 7: Specials and AI

**Files:**
- Create: `src/game/specials.ts`, `src/game/ai.ts`, `tests/unit/specials.test.ts`, `tests/unit/ai.test.ts`
- Modify: `src/game/race.ts` (call specials and kart-to-kart bumps in a new `stepRace`)

**Interfaces:**
- Produces:
  ```ts
  // specials.ts
  export interface SpecialState { meter: number /* 0..1 */; active: number /* s left */; trail: { pos: Vec2; age: number }[] }
  export const SPECIALS = { meterPerDriftSecond: 0.25, sparkTrail: { duration: 3, slow: 0.7, radius: 2 }, waveSurge: { duration: 1.2, push: 6, radius: 5 }, ram: { duration: 1.0, bump: 10 } };
  export function tryActivate(s: SpecialState, kind: Character['special']): SpecialState; // only when meter === 1
  // race.ts
  export interface Controller { (racer: Racer, race: RaceState, track: Track): InputState }
  export function stepRace(r: RaceState, track: Track, chars: Character[], inputs: Map<string, InputState>, dt: number): RaceState; // kart steps, bumps (mass from weight), specials, progress
  // ai.ts
  export function makeAI(seed: number, skill: number /* 0..1 */): Controller; // follows the centre line plus a per-AI lateral offset, looks ahead 12-20 m, drifts in tight turns, uses special at random when meter is full
  ```
- Rubber-band: AI more than 1 lap-fraction 0.15 behind the player gets +5% max speed; ahead by 0.15 gets −5%.

- [ ] **Step 1: Write failing tests:** meter fills 0.25/s while drifting and caps at 1; `tryActivate` with meter < 1 changes nothing; a kart inside a spark trail drives at 0.7× speed; ram bump pushes the lighter kart further than the heavier one; **5 AI racers simulated alone for 180 s at 60 Hz with the same seed all finish 3 laps, spend < 10% of time off-road, and the run is deterministic (same seed → same finish order)**.
- [ ] **Step 2:** Run → FAIL. Implement. Run → PASS.
- [ ] **Step 3:** Commit `feat: drift-charged specials and AI racers`.

### Task 8: Models and look-development page (test point 1)

**Files:**
- Create: `src/render/models.ts`, `src/render/lookdev.ts`, `lookdev.html`, `tests/e2e/lookdev.spec.ts`
- Modify: `vite.config.ts` (multi-page input: `index.html`, `lookdev.html`)

**Interfaces:**
- Produces: `export function buildRacerModel(c: Character): THREE.Group` — kart + driver from primitives, ≤ 1,500 triangles each, ≤ 6 materials (flat shading, `MeshLambertMaterial`); `export function renderPortrait(c: Character, size: number): HTMLCanvasElement`.
- Silhouettes (spec §8.4): Ember Vale — anvil-shaped kart, chimney exhaust, big hammer on back; Tidecaller — shell hull with fins, coral shoulder plates; Iron Mantis — spiky six-legged frame on wheels, folded mantis arms.

- [ ] **Step 1:** Write `lookdev.spec.ts`: `lookdev.html` shows 3 turntable models and 3 portraits with names; triangle count per model reported in the page ≤ 1,500.
- [ ] **Step 2:** Implement. Verify `npx playwright test tests/e2e/lookdev.spec.ts --trace off` PASS. Take a screenshot at deviceScaleFactor 2 and check by eye that no model resembles an existing game character.
- [ ] **Step 3:** Commit `feat: low-poly character models and look-dev page`, push, merge the PR to `main` after owner OK so Pages deploys.
- [ ] **Step 4: Test point 1.** Send the owner `https://christopherparker4931.github.io/shiny-waffle/lookdev.html`. Wait for their feedback; apply changes before Task 9.

### Task 9: Race scene, HUD and game loop (test point 2)

**Files:**
- Create: `src/game/loop.ts`, `src/render/scene.ts`, `src/ui/hud.ts`, `src/ui/debug.ts`, `tests/unit/loop.test.ts`, `tests/e2e/race.spec.ts`
- Modify: `src/main.ts`, `index.html`

**Interfaces:**
- Produces:
  ```ts
  export function makeLoop(step: (dt: number) => void, render: () => void, fixedDt = 1/60): { frame(nowMs: number): void; reset(): void }; // clamps frame dt to 0.1 s, max 5 steps/frame
  ```
- Screens: Title ("SHINY-WAFFLE", Tap to start) → Character select (3 portraits, stat bars, catchphrase) → Race (countdown "ROUND 1 — RACE!", then "3, 2, 1, GO!") → Results (positions, best lap, Share / Retry / Menu). Track select is skipped (one track).
- HUD: lap "1/3", position "3rd", race timer `m:ss.cc`, drift-charge spark colour on the kart, special meter ring on the special button.
- Camera: chase camera 6 m behind, 2.5 m up, smooth follow; slight FOV increase during boost.
- Pause when the page is hidden (`visibilitychange`) or in portrait.

- [ ] **Step 1: Write failing loop tests:** 1 frame of 16.7 ms → 1 step; one frame of 3 s (tab was hidden) → exactly 5 steps of 1/60 and no more (**Review Focus 1**); `reset()` clears the accumulator.
- [ ] **Step 2:** Run → FAIL. Implement loop. Run → PASS.
- [ ] **Step 3: Write e2e tests (iPhone 13 landscape and Pixel 7 landscape):** tap through to the race; countdown appears; after 4 s the timer is running; **set viewport to portrait → rotate screen is visible and the timer stops; back to landscape → it resumes and the canvas matches the new size (Review Focus 4)**; with `?debug` the fps overlay is visible, without it it is not; 30 s of play with keyboard steering logs no console errors.
- [ ] **Step 4:** Implement scene, HUD and wiring. Run `npm test && npm run build && npx playwright test --trace off` → PASS. Check download size: `du -sh dist` ≤ 5 MB.
- [ ] **Step 5:** Commit `feat: playable Lava Temple race`.

### Task 10: Best lap and share

**Files:**
- Create: `src/game/share.ts`, `tests/unit/share.test.ts`
- Modify: `src/ui/hud.ts` (results Share button)

**Interfaces:**
- Produces:
  ```ts
  export interface Storage { get(k: string): string | null; set(k: string, v: string): void }
  export function safeStorage(): Storage;                       // wraps localStorage; falls back to in-memory if it throws
  export function loadBest(s: Storage, trackName: string): number | null;
  export function saveBestIfFaster(s: Storage, trackName: string, lapSeconds: number): boolean;
  export function formatLap(seconds: number): string;          // 72.4 -> "1:12.40"
  export function shareText(trackName: string, lapSeconds: number): string; // "Beat my 1:12.40 on Lava Temple! https://christopherparker4931.github.io/shiny-waffle/"
  export async function share(text: string): Promise<'shared' | 'copied' | 'shown'>;
  ```

- [ ] **Step 1: Write failing tests:** `formatLap(72.4) === "1:12.40"`, `formatLap(9.999) === "0:10.00"`; `shareText` exact string above; `saveBestIfFaster` stores a faster time and ignores a slower one; **`safeStorage()` when `localStorage.setItem` throws still returns a working in-memory store; `share` returns `'copied'` when `navigator.share` is missing and `'shown'` when clipboard also fails (Review Focus 5)**; a user cancelling the share sheet (AbortError) is not an error.
- [ ] **Step 2:** Run → FAIL. Implement. Run → PASS.
- [ ] **Step 3:** Commit `feat: best lap and share`. Push; open the PR; merge after owner OK so Pages deploys.
- [ ] **Step 4: Test point 2.** Send the owner `https://christopherparker4931.github.io/shiny-waffle/?debug`. Ask: Is it smooth (fps value)? Do the controls feel good? What feels wrong? Record the answers in the PR and tune `KART` constants and control layout from them.
