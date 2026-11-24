import type { NextFunction, Request, Response } from 'express';
import { findUserById } from '../modules/users/user.repository';
import { forbiddenError, unauthorizedError } from '../utils/appError';
import { verifyAccessToken } from '../utils/tokens';
import type { UserRole, UserStatus } from '../modules/users/user.model';

/** The authenticated identity attached to a request by this middleware. */
export interface AuthenticatedUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  emailVerified: boolean;
  status: UserStatus;
}

/**
 * Verifies the Bearer access token, loads the user from the database and
 * attaches a minimal identity to the request. The role is always read from
 * the database — never trusted from the client. Suspended users are denied
 * even with a technically valid token.
 */
export async function authenticate(
  request: Request,
  _response: Response,
  next: NextFunction,
): Promise<void> {
  const authorizationHeader = request.header('authorization');
  if (authorizationHeader === undefined || !authorizationHeader.startsWith('Bearer ')) {
    throw unauthorizedError('Authentication is required');
  }
  const accessToken = authorizationHeader.slice('Bearer '.length).trim();
  if (accessToken === '') {
    throw unauthorizedError('Authentication is required');
  }

  const payload = verifyAccessToken(accessToken);
  const user = await findUserById(payload.sub);
  if (user === null) {
    throw unauthorizedError('Authentication is required');
  }
  if (user.status !== 'active') {
    throw forbiddenError('This account has been suspended');
  }

  request.user = {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    emailVerified: user.emailVerified,
    status: user.status,
  };
  next();
}

/**
 * Best-effort authentication for public endpoints (e.g. the course
 * catalog detail): when a valid Bearer token is present the user is
 * attached exactly like `authenticate`; when it is missing, invalid or
 * belongs to a suspended account the request simply continues as
 * anonymous — the handler decides what an anonymous viewer may see.
 * Never throws for a missing or malformed token.
 */
export async function optionalAuthenticate(
  request: Request,
  _response: Response,
  next: NextFunction,
): Promise<void> {
  const authorizationHeader = request.header('authorization');
  if (authorizationHeader === undefined || !authorizationHeader.startsWith('Bearer ')) {
    next();
    return;
  }
  const accessToken = authorizationHeader.slice('Bearer '.length).trim();
  if (accessToken === '') {
    next();
    return;
  }
  try {
    const payload = verifyAccessToken(accessToken);
    const user = await findUserById(payload.sub);
    if (user !== null && user.status === 'active') {
      request.user = {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        emailVerified: user.emailVerified,
        status: user.status,
      };
    }
  } catch {
    // Any token problem on a public route means "anonymous", not an error.
  }
  next();
}
