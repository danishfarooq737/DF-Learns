import type { Request } from 'express';
import { unauthorizedError } from './appError';

/**
 * Returns the authenticated user's id. Throws 401 when the route ran
 * without authentication — routes that need a user must run `authenticate`
 * first, so this is a programming safeguard, not a permission check.
 */
export function requireAuthenticatedUserId(request: Request): string {
  const userId = request.user?.id;
  if (userId === undefined) {
    throw unauthorizedError('Authentication is required');
  }
  return userId;
}
