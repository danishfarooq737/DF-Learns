import type { NextFunction, Request, Response } from 'express';

/** Wraps an async route handler so rejected promises reach the central error handler. */
export function asyncHandler(
  handler: (request: Request, response: Response, next: NextFunction) => Promise<void>,
): (request: Request, response: Response, next: NextFunction) => void {
  return (request: Request, response: Response, next: NextFunction): void => {
    void handler(request, response, next).catch(next);
  };
}
