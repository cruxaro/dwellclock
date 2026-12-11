import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './browser',
  workers: 1,
  timeout: 30_000,
  use: {
    baseURL: 'http://127.0.0.1:8086',
    browserName: 'chromium',
    actionTimeout: 6500,
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'node server.js',
    url: 'http://127.0.0.1:8086',
    env: { PORT: '8086' },
    reuseExistingServer: false,
  },
});
