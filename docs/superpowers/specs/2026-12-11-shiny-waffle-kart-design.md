# Shiny-waffle — Design

Date: 2026-12-11
Status: draft, waiting for owner approval (open questions answered)

## 1. Intent

Shiny-waffle is a small, **original** 3D kart racing game that runs in a
**phone web browser**. The owner wants players to remember two things most:

1. **The racing** — it must feel good to steer, drift and boost.
2. **The characters** — a cast of original martial-arts-style fighters with
   strong personalities.

Owner's words: "I want them to remember the racing and the characters the most."

## 2. Goals

- One player races against computer-driven racers, on a phone, in landscape.
- Racing feel is the top priority: tight steering, drift-to-boost, readable tracks.
- Each character is memorable: unique look, matching kart, portrait, catchphrase,
  and different driving stats.
- A friend can play from a link. No install, no account.
- A player can share a best-lap time as text ("Beat my 1:12.40 on Lava Temple!").

## 3. Non-goals (version 1)

- Online multiplayer (owner chose computer racers only; may come later).
- Split screen (removed: does not work on a phone).
- Native app store apps.
- Accounts, leaderboards on a server, payments, ads.
- Tuning for keyboard or game controller.

## 4. Anti-goals (failure even if it "works")

- **Any resemblance to existing game IP.** Characters must not resemble
  Mortal Kombat characters (names, costumes, colour schemes such as a
  yellow-and-blue ninja pair, signature moves, catchphrases). The game must not
  copy Mario Kart characters, tracks, item set, item boxes, UI or music. Genre
  mechanics (drifting, boost, laps, computer racers) are fine.
- Touch controls that feel clumsy or hide the track under the player's thumbs.
- Low or stuttering frame rate on a normal phone. Racing feel depends on it.
- Characters that are only colour swaps of each other.

## 5. Constraints

- **Platform:** mobile browsers — iPhone Safari (owner's device) and Android
  Chrome. Landscape orientation. Show a "rotate your phone" screen in portrait.
- **Performance:** target 60 fps on a ~2020 phone (iPhone 12 class); never
  below 30 fps. Keep draw calls and polygon counts low.
- **Load:** first playable screen in under ~5 s on 4G. Total download ideally
  under 5 MB.
- **No server** for version 1. Static files only.
- **No secrets, no external APIs.** All art and sound are generated in code or
  made for this project. No third-party assets unless their licence is checked
  and recorded.
- The keyboard is kept only for developer testing on a computer.

## 6. Approaches considered

| Approach | Trade-off |
|---|---|
| **A. 3D low-poly (Three.js)** — **chosen** | Best racing feel (chase camera, real curves, hills, visible drifts). Most work; needs careful phone performance testing. |
| B. Pseudo-3D (flat road with depth, 2D character sprites) | Fastest on phones and most character detail, but flat tracks and an old-style look. |
| C. 2D top-down | Simplest, but weakest kart-racer feel; characters are small on track. |

Owner picked A. Why: racing feel is the top goal, and a chase camera with real
drifts gives the strongest feel. Character memorability is carried by bold
silhouettes, colour, portraits and catchphrases.

## 7. Decisions made with the owner

- Original kart racer, original cast (owner accepted the original-cast proposal).
- Racing and characters are the core; kart combat is secondary.
- Phone browser is the main target; landscape; touch controls first.
- Single player vs. computer racers; shareable best-lap text.
- 3D low-poly with Three.js.
- Version 1 is hosted on GitHub Pages.
- The owner tests on their iPhone at set points.

## 8. Design (calls by Claude, owner may change)

### 8.1 Tech stack
- TypeScript + Vite (dev server and static build).
- Three.js for rendering. No physics engine: custom arcade kart physics
  (simpler, more controllable feel, cheaper on phones).
- Vitest for unit tests (physics, lap/race logic, AI). Playwright (already in
  the cloud environment) for smoke tests with iPhone and Android emulation.
- Web Audio API for sound effects generated in code.
- localStorage for best-lap times and settings.

### 8.2 Race format
- 6 racers: the player + 5 computer racers. Every character appears in each race.
- 3 laps per race. Countdown "3… 2… 1… GO!" with a fighting-game-style announcer
  text ("ROUND 1 — RACE!") as part of the character flavour.
- Modes: **Quick Race** (pick character + track) and **Time Trial** (alone,
  ghost of your best lap is a stretch goal).
- Results screen: positions, best lap, "Share" button (Web Share API, with
  copy-to-clipboard fallback).

### 8.3 Driving feel
- Auto-accelerate by default (one fewer thumb needed); brake/reverse button.
- Steering: left/right touch zones on the lower left; drift/hop button and
  special-move button on the lower right. Controls are semi-transparent and
  placed so they do not hide the track.
- Drift-to-boost: hold drift while turning to charge; release for a short
  boost. Charge levels shown by spark colour on the kart.
- Off-track surfaces slow the kart; walls bounce it softly (no hard stops).
- Optional tilt steering: a switch on the select screen, off by default (iOS permission asked from the tap). Calibrated at GO!, 3° dead zone, full lock at 25°, smoothed; ◀ ▶ win over tilt; remembered on the device. Built 2026-12-12.

### 8.4 Characters (original cast, 6)
Each has: silhouette, colour palette, kart shape, portrait, catchphrase,
stats (speed / acceleration / grip / weight), and one **special move** charged
by drifting. Special moves are mild (racing stays the focus).

| Character | Concept | Kart | Stats lean | Special (charged by drifting) |
|---|---|---|---|---|
| **Ember Vale** | Forge-smith with a glowing hammer | Anvil-shaped, chimney exhaust | Balanced | Spark trail that slows karts behind |
| **Tidecaller** | Sea warrior with coral armour | Shell hull with fins | High grip | Wave surge: short boost that pushes nearby karts aside |
| **Iron Mantis** | Insect-shaped clockwork brawler | Spiky, six-legged frame on wheels | Heavy, slow accel | Ram: short charge that bumps karts it hits |
| **Hollow Crane** | Silent masked duelist in white and red | Slim, long-necked kart | Top speed, low grip | Afterimage dash: quick sideways dodge |
| **Juniper Gale** | Mountain kite-runner | Light frame with a kite sail | Fast accel, light | Updraft: short hop over hazards |
| **Old Moss** | Ancient, calm stone-and-moss sage | Boulder kart with a bonsai on top | Very heavy, high grip | Rooted: cannot be bumped for a few seconds |

Rules for the art team (or code-built models): each character must be
recognisable by **silhouette alone** at race distance; no two share a main colour.

### 8.5 Tracks (version 1: 2 tracks, a 3rd is a stretch goal)
- **Lava Temple** — wide turns, lava edges (off-track slows), one jump.
- **Tidal Docks** — tighter turns, a long drift section, wooden piers.
- Stretch: **Sky Monastery** — mountain cliffs, hairpins.
Tracks are spline-based (centre line + width), which also drives the AI racing
line, lap checkpoints and minimap.

### 8.6 Computer racers
- Follow the track spline racing line with per-character offsets and mistakes.
- Use their special move sometimes.
- Rubber-banding is mild so races stay close but fair.
- Three difficulty levels in settings.

### 8.7 Screens
Title → Character select (portraits, stats bars, catchphrase) → Track select →
Race → Results (Share / Retry / Menu). Settings: difficulty, sound, tilt, graphics
quality (low/high). Rotate-phone screen in portrait.

### 8.8 Kart combat (Claude's call)
The six drift-charged special moves are the **only** combat. No pickups, no item
boxes, no item system in version 1.

### 8.9 Character art (Claude's call)
There is no artist. All six characters, karts and portraits are built in code
from low-poly primitives (portraits rendered from the 3D models). An early
**look-development step** shows the owner 2 characters before the rest are built.

### 8.10 Delivery order (Claude's call)
1. Cloud environment (section 9).
2. **First slice** to show the owner: Lava Temple, 3 characters, touch controls,
   full race loop.
3. Remaining 3 characters, Tidal Docks, menus, settings, sharing.
4. Stretch goals.

### 8.11 Hosting (owner decided: GitHub Pages in version 1)
- Public link: `https://christopherparker4931.github.io/shiny-waffle/`.
- A GitHub Actions workflow builds the game and deploys it to GitHub Pages on
  each push to `main`. Vite `base` is set to `/shiny-waffle/`.
- GitHub Pages must be turned on with the source "GitHub Actions" (by API from
  the session if allowed, otherwise the owner does it in repository Settings → Pages).
- The share text includes this link.

### 8.12 Real-phone testing (owner decided: yes, on the owner's iPhone)
- An on-screen debug overlay (fps, frame time, draw calls) is shown with `?debug`
  in the URL.
- The owner tests from the GitHub Pages link at these set points, about 5 minutes
  each: (1) look-development of 2 characters, (2) the first slice (one full race),
  (3) the full version 1.
- At each point the owner reports: does it run smoothly, do the controls feel
  good, what feels wrong. Tuning follows that feedback.

## 9. Cloud environment for this repository

The original request was to set up a cloud environment for this repo.

- **Name:** `shiny-waffle`, personal.
- **Network:** limited. Package registries allowed (npm). No other hosts needed.
- **Environment variables:** none needed.
- **Secrets:** none needed (no external APIs).
- **Setup script** (only after `package-lock.json` exists and each step was run
  and seen to work):
  ```bash
  if [ -d shiny-waffle ]; then (cd shiny-waffle && npm ci); fi
  ```
- Playwright and Chromium are already in the cloud image; do not install another
  Playwright version.
- Do not put any change on the user's Default environment.
- Ask the owner before creating the environment.

## 10. Left to the builder

- File and module layout, code style, build configuration.
- Exact physics constants and tuning (tune on a real phone if possible).
- How low-poly models are made (built in code from primitives, or simple
  hand-made glTF files made for this project).
- Sound effect design, colours within each character's palette, UI styling.
- Exact touch-button sizes and positions (follow mobile touch target guidance,
  at least ~44 pt).
