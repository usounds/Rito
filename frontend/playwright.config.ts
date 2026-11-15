import { defineConfig, devices } from '@playwright/test';
import { fileURLToPath } from 'node:url';

// macOS 27 protects the regular Firefox app-data directory even when -profile
// points elsewhere. Keep browser bookkeeping inside disposable E2E output.
const firefoxAppData = fileURLToPath(new URL('./test-results/.firefox-app-data/', import.meta.url));
const firefoxLocalAppData = fileURLToPath(new URL('./test-results/.firefox-local-app-data/', import.meta.url));

const E2E_BASE_URL = 'http://localhost:4601';
const E2E_DATABASE_URL = 'postgresql://postgres:test@localhost:5433/rito_test';

/**
 * See https://playwright.dev/docs/test-configuration.
 */
export default defineConfig({
  testDir: './tests/e2e',
  globalTeardown: './tests/e2e/global-teardown.ts',
  /* Run tests in files in parallel */
  fullyParallel: true,
  /* Fail the build on CI if you accidentally left test.only in the source code. */
  forbidOnly: !!process.env.CI,
  /* Retry on CI only */
  retries: process.env.CI ? 2 : 0,
  /* Opt out of parallel tests on CI. */
  workers: 1,
  /* Reporter to use. See https://playwright.dev/docs/test-reporters */
  reporter: 'html',
  /* Shared settings for all the projects below. See https://playwright.dev/docs/api/class-testoptions. */
  use: {
    /* Base URL to use in actions like `await page.goto('/')`. */
    baseURL: E2E_BASE_URL,

    /* Collect trace when retrying the failed test. See https://playwright.dev/docs/trace-viewer */
    trace: 'on-first-retry',
  },

  /* Configure projects for major browsers */
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },

    {
      name: 'firefox',
      use: {
        ...devices['Desktop Firefox'],
        ...(process.platform === 'darwin' ? {
          launchOptions: {
            env: {
              ...process.env,
              MOZ_APP_DATA: firefoxAppData,
              MOZ_LOCAL_APP_DATA: firefoxLocalAppData,
            },
          },
        } : {}),
      },
    },

    {
      name: 'webkit',
      use: { ...devices['Desktop Safari'] },
    },

    /* Test against mobile viewports. */
    {
      name: 'Mobile Chrome',
      use: { ...devices['Pixel 5'] },
    },
    {
      name: 'Mobile Safari',
      use: { ...devices['iPhone 12'] },
    },
  ],

  /* Start an isolated server dedicated to E2E tests. */
  webServer: {
    command: 'pnpm run test:e2e:prepare && pnpm run test:e2e:server',
    url: E2E_BASE_URL,
    reuseExistingServer: false,
    env: {
      // E2E must never inherit the regular app database from the parent process.
      DATABASE_URL: E2E_DATABASE_URL,
      NODE_ENV: 'test',
    },
  },
});
