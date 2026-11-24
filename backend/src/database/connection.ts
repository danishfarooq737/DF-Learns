import mongoose from 'mongoose';
import { logger } from '../utils/logger';

export type DatabaseStatus = 'connected' | 'disconnected' | 'connecting' | 'error';

const readyStateMap: Record<number, DatabaseStatus> = {
  0: 'disconnected',
  1: 'connected',
  2: 'connecting',
  3: 'disconnected',
};

let listenersRegistered = false;

function registerConnectionListeners(): void {
  if (listenersRegistered) {
    return;
  }
  listenersRegistered = true;
  mongoose.connection.on('disconnected', () => {
    logger.warn('MongoDB disconnected');
  });
  mongoose.connection.on('error', (error: unknown) => {
    logger.error({ error }, 'MongoDB connection error');
  });
  mongoose.connection.on('reconnected', () => {
    logger.info('MongoDB reconnected');
  });
}

/** Returns the current Mongoose connection state in a readiness-friendly form. */
export function getDatabaseStatus(): DatabaseStatus {
  const readyState = mongoose.connection.readyState;
  return readyStateMap[readyState] ?? 'error';
}

/**
 * Connects to MongoDB. Rejects on failure (serverSelectionTimeoutMS bounds
 * the wait) so the caller can decide how to react — the server keeps
 * serving liveness, but readiness reports not_ready until the database
 * is actually connected.
 */
export async function connectDatabase(mongoUri: string): Promise<void> {
  registerConnectionListeners();
  mongoose.set('strictQuery', true);
  await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 5000 });
  logger.info('MongoDB connected');
}

const DEFAULT_RETRY_INTERVAL_MS = 5000;

/**
 * Retries `connectDatabase` in the background until MongoDB is reachable
 * (Sprint 9). The first `connect()` rejects after 5s when no server is
 * up, and Mongoose does not reconnect on its own afterwards — without
 * this loop a transient database outage at boot left the server
 * permanently disconnected (liveness up, readiness stuck at not_ready)
 * until a manual restart. The loop only returns on success; pass
 * `maxAttempts` to bound it (used by tests). Reconnecting after a
 * failed `connect()` is supported by Mongoose — the same client is
 * reused, no new connection is leaked per attempt.
 */
export async function connectDatabaseWithRetry(
  mongoUri: string,
  options: { intervalMs?: number; maxAttempts?: number } = {},
): Promise<void> {
  const intervalMs = options.intervalMs ?? DEFAULT_RETRY_INTERVAL_MS;
  const maxAttempts = options.maxAttempts ?? Number.POSITIVE_INFINITY;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      await connectDatabase(mongoUri);
      return;
    } catch (error) {
      if (attempt >= maxAttempts) {
        throw error;
      }
      logger.warn(
        { attempt, error },
        'MongoDB connection failed — retrying shortly',
      );
      await new Promise((resolve) => setTimeout(resolve, intervalMs));
    }
  }
}

/** Closes the MongoDB connection (used during graceful shutdown). */
export async function disconnectDatabase(): Promise<void> {
  await mongoose.disconnect();
  logger.info('MongoDB disconnected');
}
