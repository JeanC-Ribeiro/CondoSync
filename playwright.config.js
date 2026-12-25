import { defineConfig, devices } from '@playwright/test';

const port = Number(process.env.E2E_PORT || 3101);
const baseURL = `http://127.0.0.1:${port}`;
const channel = process.env.E2E_BROWSER_CHANNEL || undefined;

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 45_000,
  expect: { timeout: 8_000 },
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : [['list']],
  outputDir: 'test-results',
  use: {
    baseURL,
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'desktop',
      use: { ...devices['Desktop Chrome'], channel, viewport: { width: 1440, height: 900 } },
    },
    {
      name: 'mobile',
      testIgnore: /(screenshots|responsive)\.spec\.js/,
      use: {
        ...devices['Desktop Chrome'],
        channel,
        viewport: { width: 360, height: 780 },
        isMobile: false,
        hasTouch: true,
      },
    },
  ],
  webServer: {
    command: 'node scripts/db-test-prepare.js && node scripts/db-seed.js && node src/server.js',
    url: `${baseURL}/healthz`,
    reuseExistingServer: false,
    timeout: 180_000,
    env: {
      NODE_ENV: 'test',
      STORAGE_LOCAL_DIR: 'storage/tmp/e2e-uploads',
      PORT: String(port),
      HOST: '127.0.0.1',
      PUBLIC_URL: baseURL,
      ADMIN_URL: `${baseURL}/admin`,
      ALLOWED_ORIGINS: baseURL,
      RATE_LIMIT_MULTIPLIER: '50',
      LOG_LEVEL: 'warn',
    },
  },
});
