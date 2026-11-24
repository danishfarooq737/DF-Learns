import type { NextFunction, Request, Response } from 'express';
import type { ZodType } from 'zod';

/**
 * Validates the request body against a Zod schema before the handler runs.
 * A ZodError is thrown and handled centrally as a 400 VALIDATION_ERROR
 * with field-level detail — handlers only ever see valid data.
 */
export function validateBody<T>(schema: ZodType<T>) {
  return (request: Request, _response: Response, next: NextFunction): void => {
    request.body = schema.parse(request.body);
    next();
  };
}

/**
 * Validates the request query string against a Zod schema (use
 * `z.coerce` for numeric query values, which always arrive as strings).
 * The parsed result is stored on `request.validatedQuery` — handlers read
 * that instead of the raw query, so they only ever see valid data.
 */
export function validateQuery<T>(schema: ZodType<T>) {
  return (request: Request, _response: Response, next: NextFunction): void => {
    request.validatedQuery = schema.parse(request.query);
    next();
  };
}

/**
 * Validates the request path parameters against a Zod schema. The parsed
 * result is stored on `request.validatedParams` — handlers read that
 * instead of the raw params, so a path segment can never smuggle a
 * traversal sequence (e.g. `../`) or a malformed id into a service.
 */
export function validateParams<T>(schema: ZodType<T>) {
  return (request: Request, _response: Response, next: NextFunction): void => {
    request.validatedParams = schema.parse(request.params);
    next();
  };
}
