import { defineConfig, devices } from '@playwright/test';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** ESM has no __dirname — derive it from the module URL. */
const configDir = dirname(fileURLToPath(import.meta.url));

/**
 * The VM's Chromium (/opt/meta-chromium/chrome) refuses to start without
 * a Hatch WebGL domain policy: it needs
 * --hatch-webgl-allowed-domains-file=<path> plus the file's SHA-256.
 * The test browser only ever visits localhost, and the app does not use
 * WebGL at all — the all-origins policy file (e2e/webgl-policy.txt) is
 * the honest minimal way to satisfy the startup check for this
 * throwaway test instance. The hash is computed here so the file and
 * the switch can never drift apart.
 */
const webglPolicyPath = join(configDir, 'e2e', 'webgl-policy.txt');
const webglPolicySha256 = createHash('sha256')
  .update(readFileSync(webglPolicyPath))
  .digest('hex');
const webglPolicyArgs = [
  `--hatch-webgl-allowed-domains-file=${webglPolicyPath}`,
  `--hatch-webgl-allowed-domains-sha256=${webglPolicySha256}`,
];

/**
 * Playwright E2E configuration (Sprint 9). Tests run against the REAL
 * built backend (port 5001) + a REAL local mongod (single-node replica
 * set, port 27018) + the REAL built frontend served by `vite preview`
 * (port 5174). Nothing in the app is mocked — the only external service
 * is the AI provider, which stays unconfigured (its 503 path is covered
 * by backend tests). Chromium is the VM's installed binary
 * (/opt/meta-chromium/chrome) — it needs the WebGL domain policy
 * switches (see webglPolicyArgs below) or it refuses to start;
 * `npx playwright install` is not needed and would fail behind the
 * egress proxy.
 *
 * BROWSER TESTS ARE SKIPPED ON THIS VM (23 Nov 2026): the Hatch
 * Chromium build force-enables Local Network Access checks and blocks
 * every navigation from about:blank to localhost, so no real browser
 * can load the app here. full-flow.spec.ts is skipped with the full
 * evidence; api-flow.spec.ts + negative.spec.ts run the same journeys
 * over real HTTP instead. Un-skip full-flow.spec.ts the day a
 * non-Hatch browser is available.
 *
 * Run: `npm run test:e2e` (builds the frontend first).
 */
export default defineConfig({
  testDir: './e2e',
  timeout: 120_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]],
  use: {
    baseURL: 'http://localhost:5174',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        /**
         * executablePath lives in launchOptions (the top-level
         * use.executablePath was silently ignored in the first E2E runs —
         * Playwright fell back to its bundled headless shell, which is
         * not installed on this VM). The binary is the VM's installed
         * Chromium; `npx playwright install` is not needed and would
         * fail behind the egress proxy.
         */
        launchOptions: {
          executablePath: '/opt/meta-chromium/chrome',
          args: [
            ...webglPolicyArgs,
            '--no-sandbox',
            '--disable-dev-shm-usage',
            /**
             * No LNA flag here on purpose: --disable-features=
             * LocalNetworkAccessChecks was tried and does NOT unblock
             * localhost navigations in this Hatch build (verified
             * 23 Nov 2026, with and without the local-network-access
             * permission grant). Browser tests stay skipped; see the
             * config header and full-flow.spec.ts.
             */
          ],
        },
      },
    },
  ],
  globalSetup: join(configDir, 'e2e', 'global-setup.ts'),
  globalTeardown: join(configDir, 'e2e', 'global-teardown.ts'),
  webServer: [
    {
      command: 'npm --prefix ../backend start',
      /**
       * Liveness, NOT readiness: Playwright starts the webServers
       * BEFORE globalSetup runs, and globalSetup is what starts mongod
       * — so readiness (which needs MongoDB) can never be 200 at this
       * point. Liveness is 200 as soon as the process listens; global
       * setup waits for readiness itself before the tests start.
       */
      url: 'http://127.0.0.1:5001/api/v1/health',
      reuseExistingServer: false,
      timeout: 120_000,
      env: {
        NODE_ENV: 'development',
        PORT: '5001',
        MONGODB_URI: 'mongodb://127.0.0.1:27018/df-learn-e2e?replicaSet=rs0',
        FRONTEND_URL: 'http://localhost:5174',
        JWT_ACCESS_SECRET: 'e2e-access-secret-that-is-long-enough-1234',
        JWT_REFRESH_SECRET: 'e2e-refresh-secret-that-is-long-enough-1234',
        CERTIFICATE_STORAGE_PATH: join(configDir, '..', '.tmp', 'e2e-certificates'),
      },
    },
    {
      command: 'npm run preview',
      url: 'http://127.0.0.1:5174/',
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
});
