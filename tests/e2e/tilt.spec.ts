import { test, expect, type Page } from '@playwright/test';

type Game = { phase: string | null; tiltOn: boolean; playerSteer: number };
const game = (page: Page) => page.evaluate(() => (window as unknown as { __game: () => Game }).__game());

/** Sends a tilt that tips the screen's right edge down by `deg` (negative = left edge down). */
async function tiltBy(page: Page, deg: number): Promise<void> {
  await page.evaluate((d) => {
    const raw = screen.orientation?.angle ?? 0;
    const a = ((raw % 360) + 360) % 360;
    // Landscape: beta is the roll (sign flips with the rotation). Portrait: gamma is the roll.
    const init = a === 90 ? { beta: d, gamma: 0 } : a === 270 ? { beta: -d, gamma: 0 } : { beta: 0, gamma: a === 180 ? -d : d };
    window.dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: 0, ...init }));
  }, deg);
}

async function toSelect(page: Page): Promise<void> {
  await page.goto('/shiny-waffle/?debug');
  await page.getByTestId('title-start').click();
  await page.getByTestId('char-emberVale').click();
}

test('tilt switch turns on when the sensor answers, steers after GO!, and ◀ wins over tilt', async ({ page }) => {
  await toSelect(page);
  const toggle = page.getByTestId('tilt-toggle');
  await expect(toggle).toHaveText('Tilt steering: Off');
  await toggle.click();
  await tiltBy(page, 0);
  await expect(toggle).toHaveText('Tilt steering: On');

  await page.getByTestId('start').click();
  // Hold the phone 10° tipped during the countdown: that becomes straight ahead.
  for (let i = 0; i < 10; i++) {
    await tiltBy(page, 10);
    await page.waitForTimeout(50);
  }
  await expect.poll(async () => (await game(page)).phase, { timeout: 10_000 }).toBe('racing');
  expect(Math.abs((await game(page)).playerSteer)).toBeLessThan(0.05);

  // 10° + 25° = full lock to the right.
  await tiltBy(page, 35);
  await expect.poll(async () => (await game(page)).playerSteer).toBeGreaterThan(0.95);
  // Back to the calibrated angle: straight.
  await tiltBy(page, 10);
  await expect.poll(async () => Math.abs((await game(page)).playerSteer)).toBeLessThan(0.05);
  // Left edge down: left.
  await tiltBy(page, -15);
  await expect.poll(async () => (await game(page)).playerSteer).toBeLessThan(-0.95);

  // Holding ▶ wins over the left tilt.
  const r = await page.getByTestId('btn-right').boundingBox();
  await page.evaluate(([x, y]) => {
    const pad = document.getElementById('pad')!;
    pad.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 21, clientX: x, clientY: y, bubbles: true, cancelable: true, pointerType: 'touch' }));
  }, [r!.x + r!.width / 2, r!.y + r!.height / 2]);
  await expect.poll(async () => (await game(page)).playerSteer).toBe(1);
});

test('tilt switch stays off when no sensor data arrives, and the choice is remembered', async ({ page }) => {
  await toSelect(page);
  const toggle = page.getByTestId('tilt-toggle');
  await toggle.click();
  await expect(page.getByTestId('tilt-msg')).toHaveText('No tilt sensor found on this device.', { timeout: 5000 });
  await expect(toggle).toHaveText('Tilt steering: Off');

  await toggle.click();
  await tiltBy(page, 0);
  await expect(toggle).toHaveText('Tilt steering: On');
  await page.reload();
  await page.getByTestId('title-start').click();
  await expect(page.getByTestId('tilt-toggle')).toHaveText('Tilt steering: On');
});
