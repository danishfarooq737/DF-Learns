import mongoose from 'mongoose';

/**
 * Runs the callback inside a MongoDB transaction and commits on success.
 * Used where several writes must succeed or fail together (e.g. deleting a
 * course together with its sections and lessons). Requires a replica set
 * (Atlas in production; a single-node replica set in tests and in the
 * local live check) — standalone servers reject transactions, which is
 * why the callback is the only place multi-document writes happen.
 */
export async function withTransaction<T>(
  callback: (session: mongoose.ClientSession) => Promise<T>,
): Promise<T> {
  const session = await mongoose.startSession();
  try {
    let result: T | undefined;
    await session.withTransaction(async () => {
      result = await callback(session);
    });
    return result as T;
  } finally {
    await session.endSession();
  }
}

/**
 * Builds a Mongoose options object carrying the session — or an empty
 * object when there is no session. Needed because `exactOptionalPropertyTypes`
 * forbids passing `{ session: undefined }` where the option is optional.
 */
export function sessionOptions(
  session: mongoose.ClientSession | undefined,
): { session: mongoose.ClientSession } | Record<string, never> {
  return session === undefined ? {} : { session };
}
