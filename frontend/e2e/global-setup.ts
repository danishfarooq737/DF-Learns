import { spawn, type ChildProcess } from 'node:child_process';
import { promises as fsPromises } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MongoClient } from 'mongodb';

/**
 * Playwright global setup (Sprint 9). Starts a REAL local mongod as a
 * single-node replica set (the backend uses transactions), initiates the
 * set, then seeds the dev data set through the real seed script. The
 * backend + frontend are started by the `webServer` entries in
 * playwright.config.ts, which run after this setup.
 *
 * The mongod pid is written to a file so global-teardown can stop it.
 * Everything lives under ~/workspace/.tmp/e2e-* (never /tmp — the 512MB
 * tmpfs is too small for a wiredTiger replica set).
 */
const HOME = process.env.HOME ?? '';
/** ESM has no __dirname — derive it from the module URL. */
const setupDir = dirname(fileURLToPath(import.meta.url));
const MONGO_PORT = 27018;
const MONGO_DB_PATH = join(HOME, 'workspace', '.tmp', 'e2e-mongo');
const MONGOD_BINARY = join(
  HOME,
  'workspace',
  '.cache',
  'mongodb-binaries',
  'mongodb-linux-x86_64-ubuntu2404-8.2.6',
  'bin',
  'mongod',
);
const PID_FILE = join(HOME, 'workspace', '.tmp', 'e2e-mongod.pid');
const MONGODB_URI = `mongodb://127.0.0.1:${MONGO_PORT}/df-learn-e2e?replicaSet=rs0`;

async function waitForMongod(): Promise<void> {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const probe = new MongoClient(
      `mongodb://127.0.0.1:${MONGO_PORT}/?directConnection=true&serverSelectionTimeoutMS=1000`,
    );
    try {
      await probe.connect();
      await probe.close();
      return;
    } catch {
      await probe.close().catch(() => undefined);
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error(`Timed out waiting for mongod on port ${MONGO_PORT}`);
}

async function initiateReplicaSet(): Promise<void> {
  const client = new MongoClient(`mongodb://127.0.0.1:${MONGO_PORT}/?directConnection=true`);
  try {
    await client.connect();
    const admin = client.db('admin');
    try {
      await admin.command({ replSetInitiate: { _id: 'rs0', members: [{ _id: 0, host: `127.0.0.1:${MONGO_PORT}` }] } });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (!message.includes('already initialized')) {
        throw error;
      }
    }
    // Wait until this node reports itself PRIMARY.
    for (let attempt = 0; attempt < 30; attempt += 1) {
      const status = await admin.command({ replSetGetStatus: 1 });
      const members = status.members as { stateStr?: string }[];
      if (members.some((member) => member.stateStr === 'PRIMARY')) {
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
    throw new Error('Replica set never reached PRIMARY');
  } finally {
    await client.close();
  }
}

export default async function globalSetup(): Promise<void> {
  await fsPromises.mkdir(MONGO_DB_PATH, { recursive: true });
  await fsPromises.mkdir(join(HOME, 'workspace', '.tmp', 'e2e-certificates'), {
    recursive: true,
  });

  const mongod: ChildProcess = spawn(
    MONGOD_BINARY,
    [
      '--dbpath',
      MONGO_DB_PATH,
      '--port',
      String(MONGO_PORT),
      '--bind_ip',
      '127.0.0.1',
      '--replSet',
      'rs0',
      '--quiet',
    ],
    { stdio: 'ignore', detached: true },
  );
  if (mongod.pid === undefined) {
    throw new Error('Failed to start mongod for E2E');
  }
  await fsPromises.writeFile(PID_FILE, String(mongod.pid), 'utf8');
  mongod.unref();

  await waitForMongod();
  await initiateReplicaSet();

  // Seed through the real seed script (tsx), against the E2E database.
  const { execFile } = await import('node:child_process');
  const { promisify } = await import('node:util');
  const execFileAsync = promisify(execFile);
  const backendDir = join(setupDir, '..', '..', 'backend');
  await execFileAsync('npx', ['tsx', 'src/scripts/seed.ts', '--reset'], {
    cwd: backendDir,
    env: {
      ...process.env,
      NODE_ENV: 'development',
      MONGODB_URI,
      FRONTEND_URL: 'http://localhost:5174',
      JWT_ACCESS_SECRET: 'e2e-access-secret-that-is-long-enough-1234',
      JWT_REFRESH_SECRET: 'e2e-refresh-secret-that-is-long-enough-1234',
      CERTIFICATE_STORAGE_PATH: join(HOME, 'workspace', '.tmp', 'e2e-certificates'),
    },
    timeout: 120_000,
  });

  /**
   * The backend started BEFORE this setup (Playwright starts webServers
   * first), so its mongoose driver has been retrying in the background.
   * Wait until its readiness probe flips to 200 — only then is the
   * backend actually connected and the tests safe to run.
   */
  for (let attempt = 0; attempt < 30; attempt += 1) {
    try {
      const response = await fetch('http://127.0.0.1:5001/api/v1/health/ready');
      if (response.ok) {
        return;
      }
    } catch {
      // Backend not up yet — retry.
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error('Backend never became ready after seeding');
}
