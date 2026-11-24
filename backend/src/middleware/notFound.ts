import type { NextFunction, Request, Response } from 'express';
import { notFoundError } from '../utils/appError';

/** Catches every unmatched route and forwards a canonical 404 to the error handler. */
export function notFound(request: Request, _response: Response, next: NextFunction): void {
  next(notFoundError(`Route ${request.originalUrl}`));
}
