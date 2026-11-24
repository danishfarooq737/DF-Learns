import mongoose from 'mongoose';
import { logger } from '../utils/logger';

/**
 * Creates every index declared on the registered Mongoose models, and logs
 * the result per model.
 *
 * Mongoose's automatic index creation is best-effort and fails silently:
 * model operations proceed even when the background `$init` index build
 * fails (for example, MongoDB refuses `createIndexes` when free disk is
 * below its minimum). A fresh database can therefore end up with no
 * indexes at all — catalog text search then fails with "text index
 * required for $text query", and unique constraints silently do not hold.
 * The unit tests already work around this by calling `ensureIndexes()`
 * explicitly in their setup; production code never did, until now.
 *
 * Runs once after the first successful database connection (see
 * `server.ts`) and at the end of the seed script (the seed can drop the
 * whole database, which destroys its indexes). A per-model failure is
 * logged as an error but never crashes the process — the next restart
 * retries — because the server must keep serving liveness/readiness
 * through a transient database problem.
 */
export async function ensureDatabaseIndexes(): Promise<void> {
  const registeredModels = Object.values(mongoose.models);
  for (const registeredModel of registeredModels) {
    try {
      await registeredModel.ensureIndexes();
      logger.info(
        { model: registeredModel.modelName },
        'Database indexes ensured',
      );
    } catch (error) {
      logger.error(
        { model: registeredModel.modelName, error },
        'Failed to ensure database indexes — search and unique constraints may be broken until the next restart',
      );
    }
  }
}
