import { test, expect } from '@playwright/test';

const IDS = ['emberVale', 'tidecaller', 'ironMantis'];
const NAMES = ['Ember Vale', 'Tidecaller', 'Iron Mantis'];

test('look-dev page shows 3 models within budget, 3 portraits, no errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/shiny-waffle/lookdev.html');

  await expect(page.locator('canvas[data-testid="turntable"]')).toBeVisible();
  for (const id of IDS) {
    const tri = page.getByTestId(`tri-${id}`);
    await expect(tri).toBeVisible();
    await expect(tri).toHaveText(/^triangles: \d+$/);
    const n = Number((await tri.textContent())!.replace(/\D/g, ''));
    expect(n).toBeGreaterThan(50);
    expect(n).toBeLessThanOrEqual(1500);
    await expect(page.getByTestId(`portrait-${id}`)).toBeVisible();
  }
  for (const name of NAMES) {
    await expect(page.getByText(name, { exact: true })).toBeVisible();
  }
  await page.waitForTimeout(500);
  expect(errors).toEqual([]);
});
