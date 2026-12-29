import { defineConfig } from '@playwright/test';

const PORT = 4300;

export default defineConfig({
  testDir: 'e2e',
  // Vitest runs the files that end with .spec.ts.
  testMatch: '*.e2e.ts',
  outputDir: 'tmp/e2e',
  fullyParallel: true,
  forbidOnly: true,
  // Without a graphics card, the map is slow to draw.
  timeout: 60_000,
  expect: { timeout: 15_000 },
  use: {
    baseURL: `http://localhost:${PORT}`,
    // Already on most computers, and on those of GitHub.
    channel: 'chrome',
    viewport: { width: 1440, height: 800 },
    trace: 'retain-on-failure',
    launchOptions: {
      // The map needs WebGL, also on a computer without a graphics card.
      args: ['--enable-unsafe-swiftshader'],
    },
  },
  webServer: {
    // The real app, as visitors get it.
    command: `npx ng serve --configuration production --port ${PORT} --no-watch --no-live-reload`,
    url: `http://localhost:${PORT}`,
    timeout: 120_000,
  },
});
