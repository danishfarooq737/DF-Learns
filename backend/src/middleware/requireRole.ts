import type { NextFunction, Request, Response } from 'express';
import { forbiddenError, unauthorizedError } from '../utils/appError';
import type { UserRole } from '../modules/users/user.model';

/**
 * Denies access unless the authenticated user holds one of the allowed
 * roles. Must run after `authenticate`. Deny by default: an anonymous
 * request or a role outside the list is always rejected.
 */
export function requireRole(...allowedRoles: UserRole[]) {
  return (request: Request, _response: Response, next: NextFunction): void => {
    const authenticatedUser = request.user;
    if (authenticatedUser === undefined) {
      throw unauthorizedError('Authentication is required');
    }
    if (!allowedRoles.includes(authenticatedUser.role)) {
      throw forbiddenError('You do not have permission to perform this action');
    }
    next();
  };
}

/**
 * Allows a request only when the authenticated user is an admin, or when
 * the route parameter names their own user id. Guards against IDOR:
 * a student cannot read or modify another student's record by guessing ids.
 */
export function requireSelfOrAdmin(routeParamName = 'userId') {
  return (request: Request, _response: Response, next: NextFunction): void => {
    const authenticatedUser = request.user;
    if (authenticatedUser === undefined) {
      throw unauthorizedError('Authentication is required');
    }
    const targetUserId = request.params[routeParamName];
    if (authenticatedUser.role !== 'admin' && authenticatedUser.id !== targetUserId) {
      throw forbiddenError('You do not have permission to perform this action');
    }
    next();
  };
}
