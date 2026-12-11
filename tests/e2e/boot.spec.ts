import { test, expect } from '@playwright/test';

test('boots with a canvas and no console errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/shiny-waffle/');
  await expect(page.locator('canvas')).toHaveCount(1);
  await page.waitForTimeout(500);
  expect(errors).toEqual([]);
});
