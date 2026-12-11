import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: '/shiny-waffle/',
  build: {
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
        lookdev: fileURLToPath(new URL('./lookdev.html', import.meta.url)),
      },
    },
  },
  test: { include: ['tests/unit/**/*.test.ts'] },
});
