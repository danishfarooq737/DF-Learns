import { promises as fsPromises } from 'node:fs';
import { join } from 'node:path';

/**
 * Playwright global teardown (Sprint 9). Stops the mongod started by
 * global-setup and removes the E2E data directories, so no test
 * artefact is left behind. The backend + frontend servers are stopped
 * by Playwright itself (webServer processes).
 */
const HOME = process.env.HOME ?? '';
const PID_FILE = join(HOME, 'workspace', '.tmp', 'e2e-mongod.pid');

export default async function globalTeardown(): Promise<void> {
  try {
    const pidText = await fsPromises.readFile(PID_FILE, 'utf8');
    const pid = Number.parseInt(pidText.trim(), 10);
    if (!Number.isNaN(pid)) {
      try {
        process.kill(pid, 'SIGTERM');
      } catch {
        // Already gone.
      }
      await new Promise((resolve) => setTimeout(resolve, 2000));
      try {
        process.kill(pid, 0);
        process.kill(pid, 'SIGKILL');
      } catch {
        // Stopped after SIGTERM.
      }
    }
  } catch {
    // No pid file — nothing to stop.
  }
  await fsPromises.rm(PID_FILE, { force: true });
  await fsPromises.rm(join(HOME, 'workspace', '.tmp', 'e2e-mongo'), {
    recursive: true,
    force: true,
  });
  await fsPromises.rm(join(HOME, 'workspace', '.tmp', 'e2e-certificates'), {
    recursive: true,
    force: true,
  });
}
