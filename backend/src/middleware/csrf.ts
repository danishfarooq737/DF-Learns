import type { NextFunction, Request, Response } from 'express';
import { forbiddenError } from '../utils/appError';
import { safeEqualStrings } from '../utils/tokens';

/** Name of the non-HttpOnly cookie carrying the CSRF token. */
export const CSRF_COOKIE_NAME = 'df_csrf_token';

/** Name of the header the client must send back with the CSRF token. */
export const CSRF_HEADER_NAME = 'x-csrf-token';

/**
 * Double-submit cookie CSRF check for cookie-authenticated state-changing
 * requests (refresh, logout). The refresh cookie is HttpOnly so JavaScript
 * cannot read it, while the CSRF cookie is readable by the frontend and
 * must be echoed back in the header — a cross-site form cannot read the
 * cookie value, so it cannot forge a matching header.
 */
export function requireCsrf(request: Request, _response: Response, next: NextFunction): void {
  const cookieToken = request.cookies?.[CSRF_COOKIE_NAME];
  const headerToken = request.header(CSRF_HEADER_NAME);
  if (
    typeof cookieToken !== 'string' ||
    typeof headerToken !== 'string' ||
    !safeEqualStrings(headerToken, cookieToken)
  ) {
    throw forbiddenError('Invalid CSRF token');
  }
  next();
}
