import { formatLap } from '../game/share';
import { readableOn } from './color';
import type { Character } from '../game/characters';
import type { InputState } from '../game/types';
import { buttonRects, type ControlLayout } from './touch';

/** 72.4 -> "1:12.40" (rounded to centiseconds). */
export function formatTime(seconds: number): string {
  return formatLap(seconds);
}

export function ordinal(n: number): string {
  const t = n % 100;
  if (t >= 11 && t <= 13) return `${n}th`;
  return `${n}${['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
}

export interface HudFrame {
  lap: number; // 1-based lap being driven (clamped to laps)
  laps: number;
  position: number; // 1-based
  time: number;
  /** Big centre text ("ROUND 1 — RACE!", "3", "GO!") or null. */
  banner: string | null;
  /** Speech-bubble catchphrase or null. */
  catchphrase: string | null;
  input: InputState;
  meter: number; // 0..1
  specialActive: boolean;
}

export interface ResultRow { name: string; color: string; time: number | null; isPlayer: boolean }

export interface ResultsOptions {
  rows: ResultRow[];
  bestLap: number | null;
  onRetry(): void;
  onMenu(): void;
  /** Stored all-time best for this track (after this race), and whether this race set it. */
  bestEver?: number | null;
  newBest?: boolean;
  /** When given, a Share button is rendered; the hud shows the outcome as a toast (or the text in a box). */
  onShare?: () => Promise<'shared' | 'copied' | 'shown' | 'cancelled'>;
  shareText?: string;
}

/** The tilt steering switch on the select screen. */
export interface TiltToggle {
  on: boolean;
  /** Called from the tap. Resolves with the new state, plus a message when the switch could not turn on. */
  onChange: (want: boolean) => Promise<{ on: boolean; message?: string }>;
}

function tiltSwitch(t: TiltToggle): HTMLElement {
  const wrap = el('div', 'tilt-wrap');
  const btn = el('button', 'tilt-toggle');
  btn.dataset.testid = 'tilt-toggle';
  btn.setAttribute('role', 'switch');
  const msg = el('div', 'tilt-msg');
  msg.dataset.testid = 'tilt-msg';
  const paint = (on: boolean) => {
    btn.textContent = `Tilt steering: ${on ? 'On' : 'Off'}`;
    btn.setAttribute('aria-checked', String(on));
    btn.classList.toggle('on', on);
  };
  paint(t.on);
  let busy = false;
  btn.addEventListener('click', () => {
    if (busy) return;
    busy = true;
    msg.textContent = '';
    // onChange must run inside this tap: iOS only shows its permission prompt from a tap.
    t.onChange(!t.on).then((r) => {
      t.on = r.on;
      paint(r.on);
      msg.textContent = r.message ?? (r.on ? 'Hold the phone like a wheel. Straight = how you hold it at GO!' : '');
      busy = false;
    });
  });
  wrap.append(btn, msg);
  return wrap;
}

const RING_R = 30;
const RING_C = 2 * Math.PI * RING_R;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

export class Hud {
  private race = el('div', 'race-hud');
  private screen = el('div', 'screen');
  private rotate = el('div', 'rotate');
  private posEl = el('div', 'hud-pos');
  private lapEl = el('div', 'hud-lap');
  private timeEl = el('div', 'hud-time');
  private bannerEl = el('div', 'banner');
  private phraseEl = el('div', 'phrase');
  private pauseBtn = el('button', 'pause-btn');
  private overlay = el('div', 'overlay');
  private btns: Record<'left' | 'right' | 'brake' | 'drift' | 'special', HTMLDivElement>;
  private ringFg: SVGCircleElement;
  private last: Record<string, string> = {};

  constructor(root: HTMLElement) {
    this.posEl.dataset.testid = 'position';
    this.lapEl.dataset.testid = 'lap';
    this.timeEl.dataset.testid = 'timer';
    this.bannerEl.dataset.testid = 'countdown';
    this.phraseEl.dataset.testid = 'catchphrase';
    this.rotate.dataset.testid = 'rotate';
    this.screen.dataset.testid = 'screen';

    const left = el('div', 'hud-left');
    left.append(this.posEl, this.lapEl);
    const top = el('div', 'hud-top');
    top.append(left, this.timeEl);

    const mk = (name: string, label: string) => {
      const b = el('div', `btn btn-${name}`);
      b.dataset.testid = `btn-${name}`;
      b.append(el('span', 'btn-label', label));
      return b;
    };
    this.btns = {
      left: mk('left', '◀'),
      right: mk('right', '▶'),
      brake: mk('brake', 'BRAKE'),
      drift: mk('drift', 'DRIFT'),
      special: mk('special', '★'),
    };
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 70 70');
    svg.classList.add('ring');
    const bg = document.createElementNS(NS, 'circle');
    const fg = document.createElementNS(NS, 'circle');
    for (const c of [bg, fg]) {
      c.setAttribute('cx', '35');
      c.setAttribute('cy', '35');
      c.setAttribute('r', String(RING_R));
    }
    bg.classList.add('ring-bg');
    fg.classList.add('ring-fg');
    fg.setAttribute('stroke-dasharray', `${RING_C} ${RING_C}`);
    fg.setAttribute('stroke-dashoffset', String(RING_C));
    svg.append(bg, fg);
    this.ringFg = fg;
    this.btns.special.append(svg);
    this.btns.special.dataset.testid = 'btn-special';

    this.pauseBtn.dataset.testid = 'pause';
    this.pauseBtn.setAttribute('aria-label', 'Pause');
    this.pauseBtn.append(el('span', 'pause-bar'), el('span', 'pause-bar'));
    this.pauseBtn.addEventListener('click', (e) => {
      e.preventDefault();
      this.onPause?.();
    });
    this.overlay.dataset.testid = 'overlay';
    this.overlay.hidden = true;

    this.race.append(top, this.pauseBtn, this.bannerEl, this.phraseEl, ...Object.values(this.btns));
    this.race.hidden = true;

    const r = el('div', 'rotate-inner');
    r.append(el('div', 'rotate-icon', '📱'), el('div', 'rotate-text', 'Rotate your phone'), el('div', 'rotate-sub', 'Shiny-waffle plays in landscape'));
    this.rotate.append(r);
    this.rotate.hidden = true;
    this.screen.hidden = true;
    root.append(this.race, this.screen, this.overlay, this.rotate);
  }

  /** Called when the race pause button is tapped. */
  onPause: (() => void) | null = null;

  /**
   * Full-screen overlay above the race (below the rotate screen):
   * - 'tap': "Tap to resume" — a tap anywhere calls onResume.
   * - 'menu': "Paused" with Resume and Quit to menu.
   * - 'restoring': graphics were lost, waiting for the browser to restore them (no input).
   * - 'reload': "Tap to reload" — a tap anywhere calls onReload.
   */
  showOverlay(kind: 'tap' | 'menu' | 'restoring' | 'reload', h: { onResume?: () => void; onQuit?: () => void; onReload?: () => void } = {}): void {
    const o = this.freshOverlay();
    o.className = `overlay overlay-${kind}`;
    o.dataset.kind = kind;
    const box = el('div', 'overlay-box');
    if (kind === 'menu') {
      box.append(el('div', 'overlay-title', 'Paused'));
      const actions = el('div', 'actions');
      const resume = el('button', 'cta', 'Resume');
      resume.dataset.testid = 'resume';
      resume.addEventListener('click', () => h.onResume?.());
      const quit = el('button', 'cta ghost', 'Quit to menu');
      quit.dataset.testid = 'quit';
      quit.addEventListener('click', () => h.onQuit?.());
      actions.append(resume, quit);
      box.append(actions);
    } else if (kind === 'restoring') {
      box.append(el('div', 'overlay-title', 'Restoring graphics…'));
    } else {
      const tap = el('div', 'overlay-title', kind === 'tap' ? 'Tap to resume' : 'Tap to reload');
      tap.dataset.testid = kind === 'tap' ? 'tap-resume' : 'tap-reload';
      box.append(tap);
      if (kind === 'reload') box.append(el('div', 'overlay-sub', 'The graphics could not be restored.'));
      const cb = kind === 'tap' ? h.onResume : h.onReload;
      o.addEventListener('click', (e) => {
        e.preventDefault();
        cb?.();
      }, { once: true });
    }
    o.append(box);
    o.hidden = false;
  }

  hideOverlay(): void {
    this.freshOverlay();
  }

  /** Swap in a new, empty, hidden overlay element (drops any listeners of the old one). */
  private freshOverlay(): HTMLDivElement {
    const fresh = el('div', 'overlay');
    fresh.dataset.testid = 'overlay';
    fresh.hidden = true;
    this.overlay.replaceWith(fresh);
    this.overlay = fresh;
    return fresh;
  }

  get overlayKind(): string | null {
    return this.overlay.hidden ? null : this.overlay.dataset.kind ?? null;
  }

  setRotate(visible: boolean): void {
    this.rotate.hidden = !visible;
  }

  layoutButtons(l: ControlLayout): void {
    const rects = buttonRects(l);
    for (const k of Object.keys(rects) as (keyof typeof rects)[]) {
      const b = this.btns[k], r = rects[k];
      Object.assign(b.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
    }
  }

  showRace(): void {
    this.hideScreen();
    this.race.hidden = false;
    this.last = {};
  }

  hideRace(): void {
    this.race.hidden = true;
  }

  private set(key: string, e: HTMLElement, text: string): void {
    if (this.last[key] === text) return;
    this.last[key] = text;
    e.textContent = text;
  }

  private toggle(key: string, e: HTMLElement, cls: string, on: boolean): void {
    const k = `${key}:${cls}`;
    const v = on ? '1' : '0';
    if (this.last[k] === v) return;
    this.last[k] = v;
    e.classList.toggle(cls, on);
  }

  update(f: HudFrame): void {
    this.set('pos', this.posEl, ordinal(f.position));
    this.set('lap', this.lapEl, `LAP ${Math.min(f.lap, f.laps)}/${f.laps}`);
    this.set('time', this.timeEl, formatTime(f.time));
    this.set('banner', this.bannerEl, f.banner ?? '');
    this.toggle('banner', this.bannerEl, 'show', f.banner !== null);
    this.toggle('banner', this.bannerEl, 'small', f.banner !== null && f.banner.length > 4);
    this.set('phrase', this.phraseEl, f.catchphrase ? `“${f.catchphrase}”` : '');
    this.toggle('phrase', this.phraseEl, 'show', f.catchphrase !== null);
    const i = f.input;
    this.toggle('l', this.btns.left, 'on', i.steer < 0);
    this.toggle('r', this.btns.right, 'on', i.steer > 0);
    this.toggle('b', this.btns.brake, 'on', i.brake);
    this.toggle('d', this.btns.drift, 'on', i.drift);
    this.toggle('s', this.btns.special, 'on', i.special);
    this.toggle('s', this.btns.special, 'ready', f.meter >= 1);
    this.toggle('s', this.btns.special, 'active', f.specialActive);
    const off = (RING_C * (1 - Math.max(0, Math.min(1, f.meter)))).toFixed(1);
    if (this.last.ring !== off) {
      this.last.ring = off;
      this.ringFg.setAttribute('stroke-dashoffset', off);
    }
  }

  // ---------- screens ----------

  private hideScreen(): void {
    this.screen.hidden = true;
    this.screen.replaceChildren();
    this.screen.className = 'screen';
  }

  showTitle(onStart: () => void): void {
    this.hideRace();
    this.screen.replaceChildren();
    this.screen.className = 'screen title';
    const logo = el('h1', 'logo', 'SHINY-WAFFLE');
    const sub = el('div', 'logo-sub', 'Lava Temple');
    const tap = el('button', 'cta pulse', 'Tap to start');
    tap.dataset.testid = 'title-start';
    // The tap target is a fresh element, not the persistent `.screen`: a listener added to an
    // ancestor during a click (e.g. Results → Menu) would otherwise fire for that same click.
    const area = el('div', 'title-area');
    area.dataset.testid = 'title';
    area.append(logo, sub, tap);
    area.addEventListener('click', (e) => {
      e.preventDefault();
      onStart();
    }, { once: true });
    this.screen.append(area);
    this.screen.hidden = false;
  }

  showSelect(chars: Character[], portraits: Map<string, string>, onStart: (id: string) => void, tilt?: TiltToggle): void {
    this.hideRace();
    this.screen.replaceChildren();
    this.screen.className = 'screen select';
    const h = el('h2', 'select-title', 'Choose your racer');
    const row = el('div', 'cards');
    const start = el('button', 'cta', 'Start');
    start.dataset.testid = 'start';
    start.disabled = true;
    let chosen: string | null = null;
    const cards: HTMLElement[] = [];
    for (const c of chars) {
      const card = el('button', 'char');
      card.dataset.testid = `char-${c.id}`;
      card.style.setProperty('--primary', c.colors.primary);
      const img = el('img', 'portrait');
      img.src = portraits.get(c.id) ?? '';
      img.alt = `${c.name} portrait`;
      const info = el('div', 'char-info');
      const name = el('div', 'char-name', c.name);
      name.style.color = readableOn(c.colors.primary, '#1b0f1f');
      const stats = el('div', 'stats');
      for (const [label, v] of [
        ['SPD', c.stats.speed],
        ['ACC', c.stats.accel],
        ['GRP', c.stats.grip],
        ['WGT', c.stats.weight],
      ] as const) {
        const s = el('div', 'stat');
        const bar = el('div', 'bar');
        const fill = el('div', 'fill');
        fill.style.width = `${(v / 5) * 100}%`;
        bar.append(fill);
        s.append(el('span', 'stat-label', label), bar);
        stats.append(s);
      }
      info.append(name, stats, el('div', 'quote', `“${c.catchphrase}”`));
      card.append(img, info);
      card.addEventListener('click', () => {
        chosen = c.id;
        for (const k of cards) k.classList.toggle('picked', k === card);
        start.disabled = false;
        start.textContent = `Start as ${c.name}`;
      });
      cards.push(card);
      row.append(card);
    }
    start.addEventListener('click', () => {
      if (chosen) onStart(chosen);
    });
    const bottom = el('div', 'select-bottom');
    if (tilt) bottom.append(tiltSwitch(tilt));
    bottom.append(start);
    this.screen.append(h, row, bottom);
    this.screen.hidden = false;
  }

  showResults(o: ResultsOptions): void {
    this.hideRace();
    this.screen.replaceChildren();
    this.screen.className = 'screen results';
    this.screen.dataset.testid = 'screen';
    const box = el('div', 'results-box');
    box.dataset.testid = 'results';
    box.append(el('h2', 'results-title', 'RESULTS'));
    const list = el('ol', 'results-list');
    o.rows.forEach((r, i) => {
      const li = el('li', r.isPlayer ? 'me' : '');
      const dot = el('span', 'dot');
      dot.style.background = r.color;
      li.append(el('span', 'rpos', ordinal(i + 1)), dot, el('span', 'rname', r.name), el('span', 'rtime', r.time === null ? '—' : formatTime(r.time)));
      list.append(li);
    });
    const best = el('div', 'best', `Your best lap: ${o.bestLap === null ? '—' : formatTime(o.bestLap)}`);
    best.dataset.testid = 'best-lap';
    const bestEver = o.bestEver != null ? el('div', 'best', `Best ever: ${formatTime(o.bestEver)}${o.newBest ? ' — New best!' : ''}`) : null;
    if (bestEver) bestEver.dataset.testid = 'best-ever';
    const toast = el('div', 'toast');
    toast.dataset.testid = 'toast';
    toast.hidden = true;
    const textBox = el('textarea', 'share-text');
    textBox.dataset.testid = 'share-text';
    textBox.readOnly = true;
    textBox.hidden = true;
    let toastTimer = 0;
    const actions = el('div', 'actions');
    const shareSlot = el('span', 'share-slot');
    shareSlot.dataset.slot = 'share';
    if (o.onShare) {
      const share = el('button', 'cta', 'Share');
      share.dataset.testid = 'share';
      let busy = false;
      share.addEventListener('click', () => {
        if (busy) return;
        busy = true;
        share.disabled = true;
        void o.onShare!().finally(() => {
          busy = false;
          share.disabled = false;
        }).then((r) => {
          if (r === 'cancelled') return;
          if (r === 'shown') {
            textBox.value = o.shareText ?? '';
            textBox.hidden = false;
            textBox.focus();
            textBox.select();
            return;
          }
          toast.textContent = r === 'shared' ? 'Shared!' : 'Copied!';
          toast.hidden = false;
          clearTimeout(toastTimer);
          toastTimer = window.setTimeout(() => (toast.hidden = true), 2500);
        });
      });
      shareSlot.append(share);
    }
    const retry = el('button', 'cta', 'Retry');
    retry.dataset.testid = 'retry';
    retry.addEventListener('click', o.onRetry);
    const menu = el('button', 'cta ghost', 'Menu');
    menu.dataset.testid = 'menu';
    menu.addEventListener('click', o.onMenu);
    actions.append(shareSlot, retry, menu);
    box.append(list, best);
    if (bestEver) box.append(bestEver);
    box.append(actions, toast, textBox);
    this.screen.append(box);
    this.screen.hidden = false;
  }
}
