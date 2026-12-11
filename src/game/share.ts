export interface Storage {
  get(k: string): string | null;
  set(k: string, v: string): void;
}

const GAME_URL = 'https://christopherparker4931.github.io/shiny-waffle/';
const key = (track: string): string => `shiny-waffle.best.${track}`;

/** localStorage wrapper that falls back to an in-memory store if storage is missing or throws. */
export function safeStorage(): Storage {
  const memory = new Map<string, string>();
  return {
    get(k) {
      // Memory always holds the most recent write, even if localStorage rejected it.
      const m = memory.get(k);
      if (m !== undefined) return m;
      try {
        const v = localStorage.getItem(k);
        if (v !== null) return v;
      } catch {
        /* storage unavailable */
      }
      return null;
    },
    set(k, v) {
      memory.set(k, v);
      try {
        localStorage.setItem(k, v);
      } catch {
        /* memory copy is enough */
      }
    },
  };
}

export function loadBest(s: Storage, trackName: string): number | null {
  const raw = s.get(key(trackName));
  if (raw === null) return null;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Stores the lap if it beats the saved best (or none is saved). Returns true when stored. */
export function saveBestIfFaster(s: Storage, trackName: string, lapSeconds: number): boolean {
  if (!Number.isFinite(lapSeconds) || lapSeconds <= 0) return false;
  const best = loadBest(s, trackName);
  if (best !== null && lapSeconds >= best) return false;
  s.set(key(trackName), String(lapSeconds));
  return true;
}

/** 72.4 -> "1:12.40" */
export function formatLap(seconds: number): string {
  const cs = Math.max(0, Math.round(seconds * 100));
  const m = Math.floor(cs / 6000);
  const s = Math.floor((cs % 6000) / 100);
  return `${m}:${String(s).padStart(2, '0')}.${String(cs % 100).padStart(2, '0')}`;
}

export function shareText(trackName: string, lapSeconds: number): string {
  return `Beat my ${formatLap(lapSeconds)} on ${trackName}! ${GAME_URL}`;
}

/**
 * Share via the native sheet, else copy to the clipboard, else report 'shown' so the UI can display
 * the text for manual copying. 'cancelled' means the user dismissed the share sheet (not an error).
 */
export async function share(text: string): Promise<'shared' | 'copied' | 'shown' | 'cancelled'> {
  const nav = typeof navigator === 'undefined' ? undefined : navigator;
  if (nav && typeof nav.share === 'function') {
    try {
      await nav.share({ text });
      return 'shared';
    } catch (e) {
      if ((e as { name?: string } | null)?.name === 'AbortError') return 'cancelled';
    }
  }
  try {
    if (nav?.clipboard && typeof nav.clipboard.writeText === 'function') {
      await nav.clipboard.writeText(text);
      return 'copied';
    }
  } catch {
    /* fall through */
  }
  return 'shown';
}
