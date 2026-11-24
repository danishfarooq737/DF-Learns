import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { promises as fsPromises } from 'node:fs';
import { join } from 'node:path';
import { MongoMemoryReplSet, MongoMemoryServer } from 'mongodb-memory-server';
import { connectDatabase, disconnectDatabase } from '../database/connection';
import mongoose from 'mongoose';

/**
 * Test MongoDB helpers. The egress proxy drops the automatic mongod
 * binary download, so tests use the locally cached binary when present
 * (~/workspace/.cache/mongodb-binaries/, fetched with curl in Sprint 2).
 * Set MONGOMS_SYSTEM_BINARY to override the binary path.
 *
 * Two flavours exist: a standalone server (fast, no transactions) and a
 * single-node replica set (transactions work — required by any test that
 * exercises delete cascades).
 *
 * Data lives under ~/workspace/.tmp, NOT /tmp: /tmp is a 512MB tmpfs and
 * a wiredTiger replica set needs more than its free space.
 */

export function resolveSystemBinary(): string | undefined {
  if (process.env.MONGOMS_SYSTEM_BINARY !== undefined) {
    return process.env.MONGOMS_SYSTEM_BINARY;
  }
  const homeDirectory = process.env.HOME ?? '';
  const cachedBinaryPath = join(
    homeDirectory,
    'workspace',
    '.cache',
    'mongodb-binaries',
    'mongodb-linux-x86_64-ubuntu2404-8.2.6',
    'bin',
    'mongod',
  );
  return existsSync(cachedBinaryPath) ? cachedBinaryPath : undefined;
}

function testDataPath(name: string): string {
  return join(process.env.HOME ?? '', 'workspace', '.tmp', 'mongo-test-data', name);
}

/**
 * Sprint 9 fix — the flaky full suite's root cause. Every test file
 * previously shared the SAME fixed dbPaths ("standalone" / "replset"),
 * so two files starting a replica set in parallel clashed on one
 * directory (mongod exited 100) and stopTestMongo() deleted the shared
 * directories while another file was still using them. Each server now
 * gets a unique data directory (pid + timestamp + random suffix), and
 * stopTestMongo() removes only that instance's own directory.
 */
const instanceDbPaths = new WeakMap<object, string>();

function uniqueTestDataPath(name: string): string {
  const uniqueSuffix = `${process.pid}-${Date.now()}-${randomBytes(4).toString('hex')}`;
  return testDataPath(`${name}-${uniqueSuffix}`);
}

export async function startStandaloneTestMongo(): Promise<MongoMemoryServer> {
  const systemBinary = resolveSystemBinary();
  const dbPath = uniqueTestDataPath('standalone');
  await fsPromises.mkdir(dbPath, { recursive: true });
  const mongoServer = await MongoMemoryServer.create({
    instance: { dbPath },
    ...(systemBinary === undefined ? {} : { binary: { systemBinary } }),
  });
  instanceDbPaths.set(mongoServer, dbPath);
  await connectDatabase(mongoServer.getUri());
  return mongoServer;
}

export async function startReplSetTestMongo(): Promise<MongoMemoryReplSet> {
  const systemBinary = resolveSystemBinary();
  const dbPath = uniqueTestDataPath('replset');
  await fsPromises.mkdir(dbPath, { recursive: true });
  const replSet = await MongoMemoryReplSet.create({
    instanceOpts: [{ dbPath }],
    replSet: { count: 1, storageEngine: 'wiredTiger' },
    ...(systemBinary === undefined ? {} : { binary: { systemBinary } }),
  });
  instanceDbPaths.set(replSet, dbPath);
  await connectDatabase(replSet.getUri());
  return replSet;
}

export async function stopTestMongo(
  mongoServer: MongoMemoryServer | MongoMemoryReplSet | undefined,
): Promise<void> {
  await disconnectDatabase();
  await mongoose.disconnect();
  if (mongoServer !== undefined) {
    await mongoServer.stop();
    const dbPath = instanceDbPaths.get(mongoServer);
    if (dbPath !== undefined) {
      await fsPromises.rm(dbPath, { recursive: true, force: true });
    }
  }
}
