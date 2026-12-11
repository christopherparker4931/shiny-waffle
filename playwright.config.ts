import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  use: { baseURL: 'http://localhost:4173' },
  projects: [
    { name: 'iphone', use: { ...devices['iPhone 13 landscape'], browserName: 'chromium', defaultBrowserType: 'chromium' } },
    { name: 'pixel', use: { ...devices['Pixel 7 landscape'], browserName: 'chromium', defaultBrowserType: 'chromium' } },
  ],
  webServer: {
    command: 'npm run preview -- --port 4173 --strictPort',
    url: 'http://localhost:4173/shiny-waffle/',
    reuseExistingServer: false,
  },
});
