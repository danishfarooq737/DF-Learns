import mongoose from 'mongoose';
import { notFoundError } from './appError';

/**
 * Validates a route parameter as a MongoDB ObjectId. An invalid id is
 * treated as "resource does not exist" (404) — never a 500 — so callers
 * cannot probe which ids are well-formed versus missing.
 */
export function assertObjectId(value: string, resource: string): string {
  if (!mongoose.Types.ObjectId.isValid(value)) {
    throw notFoundError(resource);
  }
  return value;
}

/** True when the value parses as a MongoDB ObjectId. */
export function isObjectId(value: string): boolean {
  return mongoose.Types.ObjectId.isValid(value);
}
