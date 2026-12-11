import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: '/shiny-waffle/',
  test: { include: ['tests/unit/**/*.test.ts'] },
});
