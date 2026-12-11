/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  test: {
    environment: 'jsdom',
    globals: true,
    globalSetup: ['./tests/globalSetup.ts'],
    setupFiles: ['./tests/setup.ts'],
    env: { VITE_API_URL: 'http://api.test' },
    // Loading a lazy page on a busy machine can take several seconds; a test must not die on the
    // default five before its own, shorter, waits (see CHUNK_LOAD in App.test.tsx) can report.
    testTimeout: 15_000,
    css: false,
    coverage: { provider: 'v8', include: ['src/**/*.{ts,tsx}'], exclude: ['src/main.tsx'] },
  },
});
