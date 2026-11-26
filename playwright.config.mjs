import { defineConfig } from '@playwright/test';

// Tests run against the production build served by `astro preview` under the GitHub Pages base path.
// The contact endpoint is a fake URL that the tests intercept, so nothing leaves the machine.
const PORT = 4329;

export default defineConfig({
  testDir: 'tests',
  timeout: 30_000,
  fullyParallel: true,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}/daedalus/`,
    channel: 'chrome',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: `npx astro preview --port ${PORT} --host localhost`,
    url: `http://localhost:${PORT}/daedalus/`,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
