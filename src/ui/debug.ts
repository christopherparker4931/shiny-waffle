/** fps / frame time / draw calls overlay; created only with `?debug` in the URL. */
export function debugEnabled(search = location.search): boolean {
  return new URLSearchParams(search).has('debug');
}

export interface DebugInfo { calls: number; triangles: number; pixelRatio: number }

export class DebugOverlay {
  private el = document.createElement('div');
  private frames = 0;
  private acc = 0;
  private worst = 0;
  private maxCalls = 0;

  constructor(root: HTMLElement) {
    this.el.className = 'debug';
    this.el.dataset.testid = 'debug';
    this.el.textContent = 'fps --';
    root.append(this.el);
  }

  /** Call once per rendered frame with the frame time (ms) and the renderer's info for that frame. */
  frame(ms: number, info: DebugInfo): void {
    this.frames++;
    this.acc += ms;
    this.worst = Math.max(this.worst, ms);
    this.maxCalls = Math.max(this.maxCalls, info.calls);
    this.el.dataset.maxCalls = String(this.maxCalls);
    if (this.acc < 500) return;
    const fps = (this.frames * 1000) / this.acc;
    const avg = this.acc / this.frames;
    this.el.textContent =
      `fps ${fps.toFixed(0)} · ${avg.toFixed(1)} ms (max ${this.worst.toFixed(0)}) · calls ${info.calls} · tris ${info.triangles} · px ${info.pixelRatio}`;
    this.el.dataset.calls = String(info.calls);
    this.el.dataset.fps = fps.toFixed(1);
    this.frames = 0;
    this.acc = 0;
    this.worst = 0;
  }
}
