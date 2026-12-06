/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // Relative asset paths, so the build works from any folder, e.g. GitHub
  // Pages at https://<user>.github.io/<repo>/, whatever the repo is called.
  base: './',
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
    // Whole-game simulations take a few seconds each.
    testTimeout: 30_000,
  },
});
