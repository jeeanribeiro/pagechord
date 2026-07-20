import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  timeout: 45_000,
  retries: process.env.CI ? 1 : 0,
  // One worker: each test drives its own persistent browser profile with the
  // unpacked extension loaded.
  workers: 1,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'node e2e/server.mjs',
    port: 43170,
    reuseExistingServer: !process.env.CI,
  },
});
