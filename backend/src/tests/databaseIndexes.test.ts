import mongoose from 'mongoose';
import { type MongoMemoryReplSet } from 'mongodb-memory-server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ensureDatabaseIndexes } from '../database/indexes';
import { RefreshTokenModel } from '../modules/auth/refreshToken.model';
import { CourseModel } from '../modules/courses/course.model';
import { UserModel } from '../modules/users/user.model';
import { startReplSetTestMongo, stopTestMongo } from './testMongo';

/**
 * Index-creation tests against a real in-memory MongoDB.
 *
 * Mongoose's automatic index creation fails silently (operations proceed
 * even when the background `$init` index build fails), so a fresh
 * database can end up with no indexes: catalog text search then fails
 * with "text index required for $text query" and unique constraints do
 * not hold. `ensureDatabaseIndexes()` makes creation explicit — this
 * test drops the database first, so the indexes can only exist if the
 * function created them.
 */

let replSet: MongoMemoryReplSet;

beforeAll(async () => {
  replSet = await startReplSetTestMongo();
}, 300_000);

afterAll(async () => {
  await stopTestMongo(replSet);
});

describe('ensureDatabaseIndexes', () => {
  it('creates the declared indexes on a fresh database', async () => {
    await mongoose.connection.db?.dropDatabase();

    await ensureDatabaseIndexes();

    const courseIndexes = await CourseModel.collection.indexes();
    // A text index reports its key as { _fts: 'text', _ftsx: 1 } with the
    // indexed fields in `weights` — not as { title: 'text', ... }.
    const courseTextIndex = courseIndexes.find(
      (index) =>
        index.key._fts === 'text' &&
        index.weights?.title === 1 &&
        index.weights?.description === 1,
    );
    expect(courseTextIndex).toBeDefined();
    const slugIndex = courseIndexes.find((index) => index.key.slug === 1);
    expect(slugIndex?.unique).toBe(true);

    const userIndexes = await UserModel.collection.indexes();
    const emailIndex = userIndexes.find((index) => index.key.email === 1);
    expect(emailIndex?.unique).toBe(true);

    const tokenIndexes = await RefreshTokenModel.collection.indexes();
    const expiryIndex = tokenIndexes.find((index) => index.key.expiresAt === 1);
    expect(expiryIndex).toBeDefined();
  });
});
