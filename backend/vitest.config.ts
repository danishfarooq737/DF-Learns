import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    setupFiles: ['./src/tests/setup.ts'],
    include: ['src/tests/**/*.test.ts'],
    /**
     * The integration suites (auth, courses, enrollments) run in
     * parallel on a 1.5-CPU VM and every login pays bcrypt cost 12,
     * so a single test can legitimately take well over 5s under
     * contention. 30s keeps slow-environment flakes out without
     * hiding a genuinely hung test.
     */
    testTimeout: 30_000,
  },
});
