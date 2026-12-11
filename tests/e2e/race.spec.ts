import { test, expect, type Page } from '@playwright/test';

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  return errors;
}

async function toRace(page: Page, query = ''): Promise<void> {
  await page.goto(`/shiny-waffle/${query}`);
  await page.getByTestId('title-start').click();
  await page.getByTestId('char-emberVale').click();
  await page.getByTestId('start').click();
  await expect(page.getByTestId('countdown')).toBeVisible();
}

const timer = (page: Page) => page.getByTestId('timer');
const seconds = (t: string) => {
  const m = /^(\d+):(\d\d)\.(\d\d)$/.exec(t);
  if (!m) throw new Error(`bad timer text ${t}`);
  return Number(m[1]) * 60 + Number(m[2]) + Number(m[3]) / 100;
};
async function readTimer(page: Page): Promise<number> {
  return seconds((await timer(page).textContent()) ?? '');
}
async function timerRunning(page: Page): Promise<void> {
  await expect.poll(() => readTimer(page), { timeout: 15_000 }).toBeGreaterThan(0);
  const a = await readTimer(page);
  await expect.poll(() => readTimer(page), { timeout: 5_000 }).toBeGreaterThan(a);
}

test('tap through to the race: countdown, then the timer runs', async ({ page }) => {
  const errors = collectErrors(page);
  await toRace(page);
  await expect(page.getByTestId('countdown')).toHaveText(/ROUND 1 — RACE!|^[123]$/);
  await expect(page.getByTestId('timer')).toHaveText('0:00.00');
  await expect(page.getByTestId('lap')).toHaveText('LAP 1/3');
  await expect(page.getByTestId('position')).toHaveText(/^[1-6](st|nd|rd|th)$/);
  await page.waitForTimeout(4000);
  await timerRunning(page);
  expect(errors).toEqual([]);
});

test('portrait pauses with rotate screen; landscape resumes and resizes the canvas', async ({ page }) => {
  const errors = collectErrors(page);
  await toRace(page);
  await page.waitForTimeout(4000);
  await timerRunning(page);

  const land = page.viewportSize()!;
  await page.setViewportSize({ width: land.height, height: land.width });
  await expect(page.getByTestId('rotate')).toBeVisible();
  await page.waitForTimeout(200); // let the in-flight frame land
  const t1 = await readTimer(page);
  await page.waitForTimeout(1200);
  expect(await readTimer(page)).toBe(t1);

  await page.setViewportSize(land);
  await expect(page.getByTestId('rotate')).toBeHidden();
  await expect.poll(() => readTimer(page), { timeout: 5_000 }).toBeGreaterThan(t1);
  const size = await page.evaluate(() => {
    const c = document.querySelector('#game canvas') as HTMLCanvasElement;
    return {
      cw: c.clientWidth, ch: c.clientHeight, w: c.width, h: c.height,
      iw: window.innerWidth, ih: window.innerHeight, pr: Number(c.dataset.pixelRatio),
    };
  });
  expect(size.cw).toBe(size.iw);
  expect(size.ch).toBe(size.ih);
  expect(size.iw).toBe(land.width);
  expect(size.ih).toBe(land.height);
  expect(size.w).toBe(Math.floor(size.iw * size.pr));
  expect(size.h).toBe(Math.floor(size.ih * size.pr));
  expect(errors).toEqual([]);
});

test('?debug shows the fps overlay and the race stays within 120 draw calls', async ({ page }) => {
  await toRace(page, '?debug');
  const dbg = page.getByTestId('debug');
  await expect(dbg).toBeVisible();
  await expect(dbg).toHaveText(/fps \d+/, { timeout: 10_000 });
  await page.waitForTimeout(5000); // into the racing phase with sparks/effects possible
  const calls = Number(await dbg.getAttribute('data-max-calls'));
  expect(calls).toBeGreaterThan(10);
  expect(calls).toBeLessThanOrEqual(120);
  console.log(`debug overlay: ${await dbg.textContent()}`);
});

test('without ?debug there is no fps overlay', async ({ page }) => {
  await toRace(page);
  await page.waitForTimeout(1000);
  await expect(page.getByTestId('debug')).toHaveCount(0);
});

test('30 s of keyboard driving logs no console errors', async ({ page }) => {
  test.setTimeout(90_000);
  const errors = collectErrors(page);
  await toRace(page);
  await page.waitForTimeout(4000);
  const t0 = Date.now();
  let i = 0;
  while (Date.now() - t0 < 30_000) {
    const key = i % 2 ? 'ArrowLeft' : 'ArrowRight';
    await page.keyboard.down(key);
    if (i % 3 === 0) await page.keyboard.down('Space');
    await page.waitForTimeout(700);
    await page.keyboard.up('Space');
    await page.keyboard.up(key);
    if (i % 5 === 4) await page.keyboard.press('ShiftLeft');
    await page.waitForTimeout(300);
    i++;
  }
  await timerRunning(page).catch(async () => {
    // The race may have finished (results screen) — also fine.
    await expect(page.getByTestId('results')).toBeVisible();
  });
  expect(errors).toEqual([]);
});

async function toResults(page: Page): Promise<void> {
  await toRace(page, '?debug');
  await page.waitForFunction(() => {
    const g = (window as unknown as { __game: () => { phase: string; time: number } }).__game();
    return g.phase === 'racing' && g.time > 0.5;
  }, null, { timeout: 20_000 });
  await page.evaluate(() => (window as unknown as { __finishPlayer: () => void }).__finishPlayer());
  await expect(page.getByTestId('results')).toBeVisible({ timeout: 15_000 });
}

test('results list unfinished racers with "—"; Menu goes to the Title (not character select)', async ({ page }) => {
  const errors = collectErrors(page);
  await toResults(page);
  const rows = page.locator('.results-list li');
  await expect(rows).toHaveCount(6);
  await expect(rows.first()).toHaveClass(/me/);
  await expect(rows.first().locator('.rtime')).toHaveText(/^\d+:\d\d\.\d\d$/);
  await expect(rows.filter({ hasText: '—' })).toHaveCount(5);
  await expect(page.getByTestId('best-lap')).toHaveText(/Your best lap: \d+:\d\d\.\d\d/);
  await page.getByTestId('menu').click();
  await expect(page.getByTestId('title-start')).toBeVisible();
  await page.waitForTimeout(300);
  await expect(page.getByTestId('title-start')).toBeVisible();
  await expect(page.getByTestId('char-emberVale')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('results Retry starts a new countdown', async ({ page }) => {
  const errors = collectErrors(page);
  await toResults(page);
  await page.getByTestId('retry').click();
  await expect(page.getByTestId('results')).toHaveCount(0);
  await expect(page.getByTestId('countdown')).toBeVisible();
  await expect(page.getByTestId('timer')).toHaveText('0:00.00');
  await expect(page.getByTestId('lap')).toHaveText('LAP 1/3');
  await expect.poll(() => page.evaluate(() => (window as unknown as { __game: () => { mode: string; phase: string } }).__game()))
    .toMatchObject({ mode: 'race', phase: 'countdown' });
  expect(errors).toEqual([]);
});

test('without ?debug the test hooks are absent', async ({ page }) => {
  await page.goto('/shiny-waffle/?autopilot');
  await expect(page.getByTestId('title-start')).toBeVisible();
  expect(await page.evaluate(() => typeof (window as unknown as { __game?: unknown }).__game)).toBe('undefined');
  expect(await page.evaluate(() => typeof (window as unknown as { __finishPlayer?: unknown }).__finishPlayer)).toBe('undefined');
});

test('results Share: copies the text and shows a toast; best ever is shown', async ({ page }) => {
  const errors = collectErrors(page);
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => undefined }, configurable: true });
  });
  await toResults(page);
  await expect(page.getByTestId('best-ever')).toHaveText(/Best ever: \d+:\d\d\.\d\d — New best!/);
  await page.getByTestId('share').click();
  await expect(page.getByTestId('toast')).toHaveText('Copied!');
  expect(errors).toEqual([]);
});

test('results Share: shows the text in a box when nothing can share or copy', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
  });
  await toResults(page);
  await page.getByTestId('share').click();
  await expect(page.getByTestId('share-text')).toBeVisible();
  await expect(page.getByTestId('share-text')).toHaveValue(/on Lava Temple!/);
});

test('results Share: a double tap calls share once', async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { __shareCalls: number };
    w.__shareCalls = 0;
    Object.defineProperty(navigator, 'share', {
      value: () => { w.__shareCalls++; return new Promise((r) => setTimeout(r, 800)); },
      configurable: true,
    });
  });
  await toResults(page);
  const btn = page.getByTestId('share');
  await btn.dispatchEvent('click');
  await btn.dispatchEvent('click');
  await expect(page.getByTestId('toast')).toHaveText('Shared!');
  expect(await page.evaluate(() => (window as unknown as { __shareCalls: number }).__shareCalls)).toBe(1);
});
