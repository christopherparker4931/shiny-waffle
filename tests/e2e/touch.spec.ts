import { test, expect, type Page } from '@playwright/test';

async function toRace(page: Page): Promise<void> {
  await page.goto('/shiny-waffle/?debug');
  await page.getByTestId('title-start').click();
  await page.getByTestId('char-emberVale').click();
  await page.getByTestId('start').click();
  await expect(page.getByTestId('countdown')).toBeVisible();
}

test('stepped pointer slide from ◀ to ▶ never drops to 0 and reaches +1; drift re-engages', async ({ page }) => {
  await toRace(page);
  const result = await page.evaluate(() => {
    const pad = document.getElementById('pad')!;
    const g = () => (window as unknown as { __game: () => { input: { steer: number; drift: boolean } } }).__game().input;
    const fire = (type: string, id: number, x: number, y: number) =>
      pad.dispatchEvent(new PointerEvent(type, { pointerId: id, clientX: x, clientY: y, bubbles: true, cancelable: true, pointerType: 'touch' }));
    const rect = (n: string) => document.querySelector(`[data-testid="btn-${n}"]`)!.getBoundingClientRect();
    const l = rect('left'), r = rect('right'), d = rect('drift');
    const y = l.top + l.height / 2;
    const steer: number[] = [];
    fire('pointerdown', 11, l.left + l.width / 2, y);
    steer.push(g().steer);
    for (let x = l.left + l.width / 2 + 4; x <= r.left + r.width / 2; x += 4) {
      fire('pointermove', 11, x, y);
      steer.push(g().steer);
    }
    fire('pointerup', 11, r.left + r.width / 2, y);
    const afterUp = g().steer;
    const outside = (() => {
      fire('pointerdown', 12, l.left - 5, y);
      const s = g().steer;
      fire('pointerup', 12, l.left - 5, y);
      return s;
    })();
    const dx = d.left + d.width / 2, dy = d.top + d.height / 2;
    const drift: boolean[] = [];
    fire('pointerdown', 13, dx, dy);
    drift.push(g().drift);
    fire('pointermove', 13, dx, d.top - 60);
    drift.push(g().drift);
    fire('pointermove', 13, dx, dy);
    drift.push(g().drift);
    fire('pointerup', 13, dx, dy);
    return { steer, afterUp, outside, drift };
  });
  expect(result.steer[0]).toBe(-1);
  expect(result.steer[result.steer.length - 1]).toBe(1);
  expect(result.steer.filter((v) => v === 0)).toEqual([]);
  expect(result.afterUp).toBe(0);
  expect(result.outside).toBe(-1);
  expect(result.drift).toEqual([true, false, true]);
});
