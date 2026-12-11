import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatLap, loadBest, safeStorage, saveBestIfFaster, share, shareText, type Storage } from '../../src/game/share';

function mem(): Storage {
  const m = new Map<string, string>();
  return { get: (k) => m.get(k) ?? null, set: (k, v) => void m.set(k, v) };
}

afterEach(() => vi.unstubAllGlobals());

describe('formatLap / shareText', () => {
  it('formats lap times', () => {
    expect(formatLap(72.4)).toBe('1:12.40');
    expect(formatLap(9.999)).toBe('0:10.00');
    expect(formatLap(59.999)).toBe('1:00.00');
  });
  it('builds the exact share text', () => {
    expect(shareText('Lava Temple', 72.4)).toBe('Beat my 1:12.40 on Lava Temple! https://christopherparker4931.github.io/shiny-waffle/');
  });
});

describe('best lap storage', () => {
  it('stores a faster time and ignores a slower one', () => {
    const s = mem();
    expect(loadBest(s, 'Lava Temple')).toBeNull();
    expect(saveBestIfFaster(s, 'Lava Temple', 80)).toBe(true);
    expect(saveBestIfFaster(s, 'Lava Temple', 75)).toBe(true);
    expect(saveBestIfFaster(s, 'Lava Temple', 90)).toBe(false);
    expect(loadBest(s, 'Lava Temple')).toBe(75);
  });
  it('ignores corrupt stored values', () => {
    const s = mem();
    s.set('shiny-waffle.best.Lava Temple', 'junk');
    expect(loadBest(s, 'Lava Temple')).toBeNull();
    expect(saveBestIfFaster(s, 'Lava Temple', 80)).toBe(true);
  });
  it('safeStorage falls back to memory when localStorage throws', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => { throw new Error('denied'); },
      setItem: () => { throw new Error('quota'); },
    });
    const s = safeStorage();
    s.set('a', '1');
    expect(s.get('a')).toBe('1');
    expect(saveBestIfFaster(s, 'T', 50)).toBe(true);
    expect(loadBest(s, 'T')).toBe(50);
  });
  it('safeStorage returns the latest write when getItem works but setItem throws', () => {
    vi.stubGlobal('localStorage', { getItem: () => '80', setItem: () => { throw new Error('quota'); } });
    const s = safeStorage();
    expect(saveBestIfFaster(s, 'T', 75)).toBe(true);
    expect(loadBest(s, 'T')).toBe(75);
  });
  it('safeStorage works when localStorage is absent', () => {
    vi.stubGlobal('localStorage', undefined);
    const s = safeStorage();
    s.set('a', '1');
    expect(s.get('a')).toBe('1');
  });
});

describe('share', () => {
  it('uses navigator.share when present', async () => {
    const sh = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { share: sh });
    expect(await share('hi')).toBe('shared');
    expect(sh).toHaveBeenCalledWith({ text: 'hi' });
  });
  it('treats a cancelled share sheet (AbortError) as not an error', async () => {
    const err = Object.assign(new Error('cancel'), { name: 'AbortError' });
    vi.stubGlobal('navigator', { share: vi.fn().mockRejectedValue(err) });
    await expect(share('hi')).resolves.toBe('cancelled');
  });
  it('copies when navigator.share is missing', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    expect(await share('hi')).toBe('copied');
    expect(writeText).toHaveBeenCalledWith('hi');
  });
  it('copies when navigator.share fails for a non-abort reason', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { share: vi.fn().mockRejectedValue(new Error('nope')), clipboard: { writeText } });
    expect(await share('hi')).toBe('copied');
  });
  it('shows the text when the clipboard also fails', async () => {
    vi.stubGlobal('navigator', { clipboard: { writeText: vi.fn().mockRejectedValue(new Error('no')) } });
    expect(await share('hi')).toBe('shown');
    vi.stubGlobal('navigator', {});
    expect(await share('hi')).toBe('shown');
  });
});
