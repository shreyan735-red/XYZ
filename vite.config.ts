import { defineConfig } from 'vitest/config';

// GitHub Pages serves the site from /<repo>/. The workflow sets BASE_PATH;
// locally we serve from root.
export default defineConfig({
  base: process.env.BASE_PATH ?? '/',
  build: { target: 'es2020', chunkSizeWarningLimit: 900 },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    testTimeout: 120_000,
  },
});
